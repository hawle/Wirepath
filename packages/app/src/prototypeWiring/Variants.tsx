/*
 * PROTOTYPE (throwaway, branch prototype/circuit-list), round 2: the app as main tabs,
 * Plan | Circuits | 3D (open with ?house=sample; ?tab=circuits opens that tab).
 *   Plan      the 2D editor only: draw, place devices, Place box. The inspector shows a device's
 *             Circuit with "Open in Circuits".
 *   Circuits  connections only, no drawing. Two layouts via ?variant=A|B:
 *               A  List and detail: Circuits on the left, the chosen Circuit's cables in the middle,
 *                  locator map + switch links + Warnings on the right.
 *               B  Schematic: one lane per Circuit (Board, Feeder, boxes, Hub links, chains), same
 *                  right column.
 *   3D        the result: the 3D view full width (routes come with the routes ticket).
 */
import { useEffect, type ReactNode } from "react";
import { Inspector } from "../workbench/Inspector.tsx";
import { Stage } from "../workbench/Stage.tsx";
import { ToolRail } from "../workbench/ToolRail.tsx";
import type { TCircuit, THop, Topology } from "./topology.ts";
import {
  boxName, circuitHover, controlsText, chainType, devType, HopRow, hopType, PinTag, PlacedBoxes,
  selectDevice, startDrag, SwitchLinksSection, TopologyWarnings, useCircuitDrop, useDrop, useSelectedDeviceId,
} from "./parts.tsx";
import { MiniMap } from "./MiniMap.tsx";
import { CircuitsCardsPage, DiagramPage, DragHint } from "./pages.tsx";
import { actions, moveItem, NO_EDITS_RESET, useTopology, useWiring, wiringStore, type MainTab } from "./wiringStore.ts";
import s from "./wiring.module.css";
import { sessionStore } from "../session/store.ts";
import { useView3d, view3dStore } from "../view3d/view3dStore.ts";
import { FrameButton, PresetButtons } from "../view3d/controls.tsx";

export const VARIANTS = [
  { key: "A", name: "Circuits: list and detail" },
  { key: "B", name: "Circuits: schematic" },
] as const;

export const variantParam = (): string => new URLSearchParams(location.search).get("variant") ?? "A";

/* ---------- main tabs ---------- */

function setTab(tab: MainTab) {
  wiringStore.getState().set({ tab, picking: null, placingBox: null });
  if (tab === "plan") view3dStore.getState().showOnly("2d");
  if (tab === "3d") view3dStore.getState().showOnly("3d");
}

/** Keep the 2D / 3D panels to one per tab; arming a 2D tool from anywhere goes to Plan. */
function useTabSync() {
  useEffect(() => {
    setTab(wiringStore.getState().tab);
    const offTool = sessionStore.subscribe((st, prev) => {
      if (st.tool !== prev.tool && st.tool !== "select" && st.tool !== "pan" && wiringStore.getState().tab !== "plan") setTab("plan");
    });
    const offView = view3dStore.subscribe((v) => {
      const tab = wiringStore.getState().tab;
      if (tab === "plan" && (v.show3d || !v.show2d)) setTab(v.show3d && !v.show2d ? "3d" : "plan");
      if (tab === "3d" && (v.show2d || !v.show3d)) setTab(v.show2d && !v.show3d ? "plan" : "3d");
    });
    return () => { offTool(); offView(); };
  }, []);
}

export function MainTabs() {
  const tab = useWiring((st) => st.tab);
  const t = useTopology();
  const tabs: [MainTab, string, ReactNode][] = [
    ["plan", "Plan", null],
    ["circuits", "Circuits", t !== null && t.warnings.length > 0 ? <span className={s.tabCount}>{t.warnings.length}</span> : null],
    ["diagram", "Circuit diagram", null],
    ["3d", "3D", null],
  ];
  return (
    <nav className={s.mainTabs} role="tablist" aria-label="Views">
      {tabs.map(([key, label, extra]) => (
        <button key={key} type="button" role="tab" className={s.mainTab} aria-selected={tab === key} onClick={() => setTab(key)}>
          {label}
          {extra}
        </button>
      ))}
    </nav>
  );
}

/** Everything between the top bar and the status bar, by tab. */
export function TabBody() {
  const tab = useWiring((st) => st.tab);
  useTabSync();
  useRefitOnTab(tab);
  if (tab === "circuits") return <><CircuitsCardsPage /><DragHint /></>;
  if (tab === "diagram") return <><DiagramPage /><DragHint /></>;
  if (tab === "3d")
    return (
      <>
        <div className={`${s.stage3d} proto-stage-wrap`} style={{ position: "relative" }}>
          <Stage />
          <div className={s.cam3d}>
            <PresetButtons />
            <FrameButton />
          </div>
        </div>
        <Inspector />
      </>
    );
  return (
    <>
      <ToolRail />
      <Stage />
      <Inspector />
    </>
  );
}

function useRefitOnTab(tab: MainTab) {
  const show2d = useView3d((v) => v.show2d);
  useEffect(() => {
    if (tab !== "plan") return;
    const ids = [100, 500].map((ms) => setTimeout(() => sessionStore.getState().fit(), ms));
    return () => ids.forEach(clearTimeout);
  }, [tab, show2d]);
}

/** Plan tab: a stand-in for a Box tool in the rail. */
export function PlaceBoxButton() {
  const tab = useWiring((st) => st.tab);
  const placing = useWiring((st) => st.placingBox);
  if (tab !== "plan") return null;
  return (
    <button type="button" className={`${s.btn} ${s.floatBtn}`} aria-pressed={placing !== null} onClick={() => wiringStore.getState().set({ placingBox: placing === null ? 2.5 : null })}>
      Place junction box
    </button>
  );
}

/* ---------- Circuits page: shared right column ---------- */

function SideColumn({ t }: { t: Topology }) {
  return (
    <aside className={`${s.col} ${s.colR}`} aria-label="Map and links">
      <section className={s.sec}>
        <MiniMap t={t} />
        <p className={s.hint}>Read-only map of the active Level. Select a switch to link its lights.</p>
      </section>
      <SwitchLinksSection />
      {t.warnings.length > 0 && (
        <section className={s.sec}>
          <div className={s.secHead}><h2>Warnings</h2></div>
          <TopologyWarnings t={t} />
        </section>
      )}
      <section className={s.sec}>
        <PlacedBoxes t={t} />
        <p className={s.hint}>Boxes are placed on the Plan tab and dragged in 3D.</p>
      </section>
    </aside>
  );
}

function PageHead({ t }: { t: Topology }) {
  const edits = useWiring((st) => st.edits);
  const changed = Object.keys(edits.assign).length + Object.keys(edits.order).length + Object.keys(edits.chains).length + Object.keys(edits.links).length + edits.userCircuits.length;
  return (
    <div className={s.pageHead}>
      <h1>Circuits</h1>
      <p className={s.hint}>
        {t.circuits.length} circuits and {t.boxes.size} junction boxes, proposed from your devices.{" "}
        {changed > 0 ? `${changed} of your changes are pinned.` : "Change anything; what you change is pinned."}
      </p>
      <div className={s.toolbar}>
        <button type="button" className={s.btn} onClick={() => actions.newCircuit("sockets", t)}>New socket circuit</button>
        <button type="button" className={s.btn} onClick={() => actions.newCircuit("lights", t)}>New light circuit</button>
        {changed > 0 && (
          <button type="button" className={s.iconBtn} onClick={() => wiringStore.getState().edit((e) => ({ ...NO_EDITS_RESET, userBoxes: e.userBoxes }))}>
            Back to the proposal
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- Circuits page A: list and detail ---------- */

const KIND_GROUP: Record<TCircuit["kind"], string> = { lights: "Lights", sockets: "Sockets", dedicated: "Dedicated", direct: "Direct connections" };

function CircuitsPageA() {
  const t = useTopology();
  const focus = useWiring((st) => st.focus);
  useEffect(() => {
    if (t !== null && (focus === null || !t.circuits.some((c) => c.id === focus))) wiringStore.getState().set({ focus: t.circuits[0]?.id ?? null });
  }, [t, focus]);
  if (t === null) return null;
  const c = t.circuits.find((x) => x.id === focus) ?? t.circuits[0];
  const kinds = [...new Set(t.circuits.map((x) => x.kind))];
  return (
    <div className={`${s.page} ${s.pageA}`}>
      <nav className={`${s.col} ${s.colL}`} aria-label="Circuit list">
        <PageHead t={t} />
        {kinds.map((k) => (
          <div key={k}>
            <div className={s.cGroup}>{KIND_GROUP[k]}</div>
            {t.circuits.filter((x) => x.kind === k).map((x) => (
              <CircuitRow key={x.id} t={t} c={x} current={x.id === c?.id} />
            ))}
          </div>
        ))}
      </nav>
      <main className={s.col} aria-label="Circuit">{c !== undefined && <Detail t={t} c={c} />}</main>
      <SideColumn t={t} />
    </div>
  );
}

function CircuitRow({ t, c, current }: { t: Topology; c: TCircuit; current: boolean }) {
  const drop = useCircuitDrop(c);
  const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned)) || c.deviceIds.some((id) => t.devices.get(id)?.pinned);
  const warn = t.warnings.some((w) => w.objectIds.some((id) => c.deviceIds.includes(id)));
  return (
    <button type="button" {...drop.props} className={`${s.cRow} ${drop.over ? s.dropOk : ""}`} aria-current={current} onClick={() => wiringStore.getState().set({ focus: c.id })} {...circuitHover(c.id)}>
      <span className={s.label}>{c.label}</span>
      <span className={s.name}>{c.name}</span>
      {pinned && <span className={s.pin} aria-label="Has pinned changes"><PinIconSmall /></span>}
      {warn && <span className={s.tabCount}>!</span>}
      <span className={s.muted}>{c.deviceIds.filter((id) => t.devices.get(id)?.kind !== "switch").length}</span>
    </button>
  );
}

function PinIconSmall() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M3 1h4l-.6 3L8 5.5H5.6V9L5 9.6 4.4 9V5.5H2L3.6 4z" fill="currentColor" />
    </svg>
  );
}

function Detail({ t, c }: { t: Topology; c: TCircuit }) {
  const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned));
  return (
    <div className={s.detail}>
      <div className={s.detailHead}>
        <span className={s.label}>{c.label}</span>
        <h2>{c.name}</h2>
        {pinned && <PinTag title="Order or chains changed by you" onUnpin={() => actions.unpinCircuit(c.id)} />}
        {c.user && <button type="button" className={s.iconBtn} onClick={() => actions.deleteCircuit(c.id)}>Delete circuit</button>}
      </div>
      <p className={s.hint}>
        {c.kind === "direct" ? "Direct connection: one cable from the board to the device." : c.kind === "dedicated" ? "Dedicated circuit through its room's junction box." : `${c.cross} mm². Drag a ${c.kind === "lights" ? "light" : "socket"} onto another circuit on the left to move it. Drag a box row to change the order.`}
      </p>
      {c.directDeviceId !== null && (
        <div className={s.hopHead}>
          <span className={s.cableKind}>Cable</span>
          <span>Board to {t.devices.get(c.directDeviceId)?.name}, {t.devices.get(c.directDeviceId)?.roomName}</span>
        </div>
      )}
      {c.hops.length === 0 && c.directDeviceId === null && <p className={s.hint}>Empty. Drag {c.kind} here from another circuit.</p>}
      {c.hops.map((hop, i) => (
        <HopRow key={hop.boxId} t={t} c={c} hop={hop} index={i} />
      ))}
    </div>
  );
}

/* ---------- Circuits page B: schematic ---------- */

function CircuitsPageB() {
  const t = useTopology();
  if (t === null) return null;
  return (
    <div className={`${s.page} ${s.pageB}`}>
      <main className={s.col} aria-label="Wiring schematic" style={{ overflowX: "auto" }}>
        <PageHead t={t} />
        <div className={s.lanes} style={{ overflow: "visible" }}>
          {t.circuits.map((c) => (
            <Lane key={c.id} t={t} c={c} />
          ))}
        </div>
      </main>
      <SideColumn t={t} />
    </div>
  );
}

function Lane({ t, c }: { t: Topology; c: TCircuit }) {
  const focus = useWiring((st) => st.focus);
  const drop = useCircuitDrop(c);
  const on = focus === c.id;
  const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned));
  return (
    <div className={`${s.lane} ${on ? s.laneOn : ""} ${drop.over ? s.dropOk : ""}`} {...drop.props} {...circuitHover(c.id)}>
      <div className={s.laneHead} role="button" tabIndex={0} onClick={() => wiringStore.getState().set({ focus: on ? null : c.id })}>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className={s.label}>{c.label}</span>
          {pinned && <PinTag title="Order or chains changed by you" onUnpin={() => actions.unpinCircuit(c.id)} />}
        </span>
        <span className={s.muted}>{c.name}</span>
        <span className={s.muted}>{c.kind === "direct" ? "Direct connection" : c.kind === "dedicated" ? "Dedicated" : `${c.cross} mm²`}</span>
        {c.user && <button type="button" className={s.iconBtn} style={{ justifySelf: "start" }} onClick={() => actions.deleteCircuit(c.id)}>Delete</button>}
      </div>
      <div className={s.track}>
        <div className={`${s.nodeBox} ${s.nodeBoard}`}>Board</div>
        {c.directDeviceId !== null && (
          <>
            <Wire hub={false} tag="Direct" />
            <Chip t={t} id={c.directDeviceId} />
          </>
        )}
        {c.hops.length === 0 && c.directDeviceId === null && <span className={s.hint} style={{ marginLeft: 12, marginTop: 6 }}>Empty: drag {c.kind} here</span>}
        {c.hops.map((hop, i) => (
          <Node key={hop.boxId} t={t} c={c} hop={hop} index={i} />
        ))}
      </div>
    </div>
  );
}

function Wire({ hub, tag }: { hub: boolean; tag: string }) {
  return (
    <span className={`${s.wire} ${hub ? s.wireHub : ""}`}>
      <span className={s.wireTag}>{tag}</span>
    </span>
  );
}

function Node({ t, c, hop, index }: { t: Topology; c: TCircuit; hop: THop; index: number }) {
  const order = c.hops.map((h) => h.boxId);
  const drop = useDrop([hopType(c.id)], (_t, from) => actions.setOrder(c.id, moveItem(order, order.indexOf(from), index)));
  return (
    <>
      <Wire hub={index > 0} tag={index === 0 ? "Feeder" : "Hub link"} />
      <div className={s.node} {...drop.props}>
        <div
          className={`${s.nodeBox} ${drop.over ? s.dropOk : ""}`}
          draggable
          tabIndex={0}
          onDragStart={(e) => startDrag(e, { [hopType(c.id)]: hop.boxId })}
          title="Drag onto another box to visit this one before it"
        >
          {boxName(t, hop.boxId)}
        </div>
        <div className={s.drops}>
          {hop.chains.map((ch, ci) => (
            <SchemChain key={ch.key} t={t} c={c} hop={hop} ci={ci} />
          ))}
          {hop.switchIds.map((id) => (
            <span key={id} className={s.dropChain}>
              <span className={s.hopWire} style={{ borderTopStyle: "dotted" }} />
              <Chip t={t} id={id} />
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

function SchemChain({ t, c, hop, ci }: { t: Topology; c: TCircuit; hop: THop; ci: number }) {
  const ch = hop.chains[ci]!;
  const all = hop.chains.map((x) => x.deviceIds);
  const type = chainType(c.id, hop.boxId);
  const sockets = ch.kind === "socket";
  const reorder = (fromId: string, beforeId: string | null) => {
    const next = all.map((x) => x.filter((y) => y !== fromId));
    const target = next[ci]!;
    const at = beforeId === null ? target.length : target.indexOf(beforeId);
    target.splice(at < 0 ? target.length : at, 0, fromId);
    actions.setChains(c.id, hop.boxId, next);
  };
  const split = (at: number) => {
    const next = all.map((x) => [...x]);
    next.splice(ci + 1, 0, next[ci]!.splice(at));
    actions.setChains(c.id, hop.boxId, next);
  };
  const join = () => {
    const next = all.map((x) => [...x]);
    next[ci - 1]!.push(...next[ci]!);
    next.splice(ci, 1);
    actions.setChains(c.id, hop.boxId, next);
  };
  return (
    <span className={s.dropChain}>
      {ch.kind === "light" && <span className={s.swChip} style={{ marginRight: 6 }}>{controlsText(t, ch)}:</span>}
      {ch.deviceIds.map((id, i) => (
        <span key={id} className={s.dropChain}>
          {i > 0 && sockets ? (
            <button type="button" className={s.cut} title="Split the chain here" onClick={() => split(i)}>split</button>
          ) : (
            <span className={s.hopWire} />
          )}
          {i > 0 && sockets && <span className={s.hopWire} />}
          <Chip t={t} id={id} reorder={sockets ? { type, onDropBefore: (from) => reorder(from, id) } : undefined} />
        </span>
      ))}
      {sockets && ci > 0 && <button type="button" className={s.cut} onClick={join} title="Join with the chain above">join</button>}
    </span>
  );
}

function Chip({ t, id, reorder }: { t: Topology; id: string; reorder?: { type: string; onDropBefore: (from: string) => void } }) {
  const dev = t.devices.get(id)!;
  const sel = useSelectedDeviceId();
  const drop = useDrop(reorder === undefined ? [] : [reorder.type], (_t, from) => from !== id && reorder?.onDropBefore(from));
  const draggable = dev.kind === "socket" || dev.kind === "light";
  return (
    <button
      type="button"
      {...drop.props}
      className={`${s.chip} ${sel === id ? s.chipSel : ""} ${dev.pinned ? s.chipPinned : ""} ${drop.over ? s.dropOk : ""}`}
      draggable={draggable}
      onDragStart={(e) => startDrag(e, { [devType(dev.kind)]: id, ...(reorder === undefined ? {} : { [reorder.type]: id }) })}
      onClick={() => selectDevice(t, id, false)}
      title={dev.pinned ? "Moved to this circuit by you (pinned). Select it and unpin in the inspector." : `${dev.name} in ${dev.roomName}`}
    >
      {dev.name} <span className={s.muted}>{dev.roomName}</span>
    </button>
  );
}

/* ---------- inspector add-on: the selected device's Circuit, every variant ---------- */

export function DeviceCircuitSection() {
  const t = useTopology();
  const id = useSelectedDeviceId();
  const dev = id === null ? undefined : t?.devices.get(id);
  if (t === null || dev === undefined || dev.kind === "board") return null;
  const c = t.circuits.find((x) => x.id === dev.circuitId);
  const options = t.circuits.filter((x) => (dev.kind === "socket" ? x.kind === "sockets" : dev.kind === "light" ? x.kind === "lights" : false));
  return (
    <section className={s.sec} aria-label="Circuit">
      <div className={s.secHead}>
        <h2>Circuit</h2>
        {dev.pinned && <PinTag title="Moved to this circuit by you" onUnpin={() => actions.unassign(dev.id)} />}
      </div>
      {options.length > 1 ? (
        <select
          value={dev.circuitId ?? ""}
          onChange={(e) => actions.assign(dev.id, e.target.value)}
          style={{ font: "inherit", background: "var(--color-paper-3)", color: "var(--color-ink)", border: "var(--rule-hair) solid var(--color-rule-2)", borderRadius: "var(--radius-card)", padding: "4px 8px" }}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>{o.label} {o.name}</option>
          ))}
        </select>
      ) : (
        <span className={s.row} style={{ padding: 0 }}>
          <span className={s.label}>{c?.label}</span> {c?.name}
        </span>
      )}
      <button type="button" className={s.btn} style={{ justifySelf: "start" }} onClick={() => { wiringStore.getState().set({ focus: c?.id ?? null }); setTab("circuits"); }}>
        Open in Circuits
      </button>
    </section>
  );
}

/* ---------- the floating prototype bar ---------- */

export function PrototypeSwitcher(): ReactNode {
  const current = variantParam();
  const i = Math.max(0, VARIANTS.findIndex((v) => v.key === current));
  const go = (d: number) => {
    const next = VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length]!;
    const url = new URL(location.href);
    url.searchParams.set("variant", next.key);
    location.assign(url);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      go(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const v = VARIANTS[i]!;
  return (
    <div
      role="toolbar"
      aria-label="Prototype variants"
      style={{
        position: "fixed", left: "50%", bottom: 40, transform: "translateX(-50%)", zIndex: 9999,
        display: "flex", gap: 12, alignItems: "center", padding: "6px 14px", borderRadius: 999,
        background: "var(--color-ink)", color: "var(--color-paper)", fontSize: 13, boxShadow: "0 4px 18px rgb(0 0 0 / 0.5)",
      }}
    >
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant" style={{ all: "unset", cursor: "pointer", padding: "0 4px" }}>←</button>
      <span>{v.key} ({v.name})</span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant" style={{ all: "unset", cursor: "pointer", padding: "0 4px" }}>→</button>
      <span style={{ opacity: 0.6 }}>Alt ← →</span>
    </div>
  );
}
