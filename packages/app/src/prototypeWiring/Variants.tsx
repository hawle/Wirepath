/*
 * PROTOTYPE (throwaway, branch prototype/circuit-list): where the Milestone 4 Circuit list lives,
 * three ways, switchable via ?variant=A|B|C on the Workbench (open with ?house=sample).
 *   A  Inspector tab: the right-hand column gets two tabs, Inspector and Circuits (a tree).
 *   B  Circuits drawer: a resizable drawer under the 2D / 3D panels, one column per Circuit.
 *   C  Schematic panel: a third panel beside 2D, one lane per Circuit: board, boxes, chains.
 * Shared by all three: the plan overlay (boxes, the focused Circuit's cables as straight lines),
 * switch-gang links in the inspector, Place box, and the topology Warnings in the status bar.
 */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Inspector } from "../workbench/Inspector.tsx";
import { Stage } from "../workbench/Stage.tsx";
import type { TCircuit, THop, Topology } from "./topology.ts";
import {
  boxName, circuitHover, controlsText, CircuitCard, chainType, devType, hopType, PinTag,
  PlacedBoxes, selectDevice, startDrag, TopologyWarnings, useCircuitDrop, useDrop, useSelectedDeviceId, WiringToolbar,
} from "./parts.tsx";
import { actions, moveItem, useTopology, useWiring, wiringStore } from "./wiringStore.ts";
import s from "./wiring.module.css";
import { sessionStore } from "../session/store.ts";
import { useView3d } from "../view3d/view3dStore.ts";

export const VARIANTS = [
  { key: "A", name: "Inspector tab" },
  { key: "B", name: "Circuits drawer" },
  { key: "C", name: "Schematic panel" },
] as const;

export const variantParam = (): string => new URLSearchParams(location.search).get("variant") ?? "A";

/* ---------- A: Inspector | Circuits tabs ---------- */

export function InspectorA() {
  const [tab, setTab] = useState<"inspector" | "circuits">("inspector");
  const t = useTopology();
  return (
    <aside style={{ gridArea: "insp", display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", minHeight: 0, borderLeft: "var(--rule-hair) solid var(--color-rule)" }}>
      <div className={s.tabs} role="tablist">
        <button type="button" role="tab" className={s.tab} aria-selected={tab === "inspector"} onClick={() => setTab("inspector")}>Inspector</button>
        <button type="button" role="tab" className={s.tab} aria-selected={tab === "circuits"} onClick={() => setTab("circuits")}>
          Circuits
          {t !== null && t.warnings.length > 0 && <span className={s.tabCount}>{t.warnings.length}</span>}
        </button>
      </div>
      <div style={{ overflowY: "auto", minHeight: 0, display: "grid", alignContent: "start" }}>
        {tab === "inspector" ? <InspectorBody /> : t !== null && <CircuitsTree t={t} />}
      </div>
    </aside>
  );
}

/** The normal inspector without its own aside border (variant A puts it under a tab). */
function InspectorBody() {
  return (
    <div style={{ display: "contents" }} className="proto-insp-body">
      <Inspector />
    </div>
  );
}

function CircuitsTree({ t }: { t: Topology }) {
  return (
    <>
      <section className={s.sec}>
        <WiringToolbar t={t} />
        <PlacedBoxes t={t} />
      </section>
      {t.warnings.length > 0 && (
        <section className={s.sec}>
          <TopologyWarnings t={t} />
        </section>
      )}
      <section className={s.sec}>
        <p className={s.hint}>Drag a socket or light onto another circuit. Drag a box row to change the order.</p>
        <div className={s.listA}>
          {t.circuits.map((c) => (
            <CircuitCard key={c.id} t={t} c={c} />
          ))}
        </div>
      </section>
    </>
  );
}

/* ---------- B: Circuits drawer under the stage ---------- */

/** Refit the plan when a panel opens or closes (the plan does not follow a resized panel yet). */
function useRefit(dep: unknown) {
  const show3d = useView3d((v) => v.show3d);
  const show2d = useView3d((v) => v.show2d);
  useEffect(() => {
    const ids = [150, 600, 1500].map((ms) => setTimeout(() => sessionStore.getState().fit(), ms));
    return () => ids.forEach(clearTimeout);
  }, [dep, show3d, show2d]);
}

export function StageB() {
  const open = useWiring((st) => st.panelOpen);
  useRefit(open);
  const [h, setH] = useState(300);
  const t = useTopology();
  const ref = useRef<HTMLDivElement>(null);
  const drag = (e: PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const move = (ev: globalThis.PointerEvent) => setH(Math.max(140, Math.min(box.height - 160, box.bottom - ev.clientY)));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };
  return (
    <div ref={ref} className="proto-stage-wrap" style={{ gridArea: "stage", display: "grid", minHeight: 0, minWidth: 0, gridTemplateRows: open ? `minmax(0, 1fr) 6px ${h}px` : "minmax(0, 1fr)" }}>
      <Stage />
      {open && t !== null && (
        <>
          <div className={s.resize} role="separator" aria-orientation="horizontal" tabIndex={0} onPointerDown={drag} />
          <section className={s.drawer} aria-label="Circuits">
            <div className={s.drawerBar}>
              <h2>Circuits</h2>
              <span className={s.muted}>{t.circuits.length} circuits, {t.boxes.size} boxes</span>
              <span style={{ flex: 1 }} />
              <WiringToolbar t={t} />
              <button type="button" className={s.iconBtn} onClick={() => wiringStore.getState().set({ panelOpen: false })}>Hide</button>
            </div>
            <div className={s.columns}>
              <div className={s.drawerSide}>
                <TopologyWarnings t={t} />
                <PlacedBoxes t={t} />
              </div>
              {t.circuits.map((c) => (
                <div key={c.id} className={s.column}>
                  <CircuitCard t={t} c={c} defaultOpen />
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/* ---------- C: schematic panel beside 2D ---------- */

export function StageC() {
  const open = useWiring((st) => st.panelOpen);
  useRefit(open);
  const t = useTopology();
  const [split, setSplit] = useState(0.5);
  const ref = useRef<HTMLDivElement>(null);
  const drag = (e: PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const move = (ev: globalThis.PointerEvent) => setSplit(Math.max(0.25, Math.min(0.75, (ev.clientX - box.left) / box.width)));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };
  return (
    <div ref={ref} className="proto-stage-wrap" style={{ gridArea: "stage", display: "grid", minHeight: 0, minWidth: 0, gridTemplateColumns: open ? `minmax(0, ${split}fr) 6px minmax(0, ${1 - split}fr)` : "minmax(0, 1fr)" }}>
      <Stage />
      {open && t !== null && (
        <>
          <div className={s.resize} style={{ cursor: "col-resize", height: "auto", width: 6 }} role="separator" aria-orientation="vertical" tabIndex={0} onPointerDown={drag} />
          <section className={s.schematic} aria-label="Wiring schematic">
            <div className={s.schemBar}>
              <h2>Wiring</h2>
              <WiringToolbar t={t} />
              <span style={{ flex: 1 }} />
              <button type="button" className={s.iconBtn} onClick={() => wiringStore.getState().set({ panelOpen: false })}>Hide</button>
            </div>
            <div className={s.lanes}>
              <TopologyWarnings t={t} compact />
              <PlacedBoxes t={t} />
              {t.circuits.map((c) => (
                <Lane key={c.id} t={t} c={c} />
              ))}
            </div>
          </section>
        </>
      )}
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
      onClick={() => selectDevice(t, id)}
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
      <button type="button" className={s.btn} style={{ justifySelf: "start" }} onClick={() => wiringStore.getState().set({ focus: c?.id ?? null, panelOpen: true })}>
        Show circuit
      </button>
    </section>
  );
}

/* ---------- top bar toggle for B and C ---------- */

export function WiringToggle() {
  const open = useWiring((st) => st.panelOpen);
  if (variantParam() === "A") return null;
  return (
    <button type="button" className={s.btn} aria-pressed={open} onClick={() => wiringStore.getState().set({ panelOpen: !open })}>
      {variantParam() === "B" ? "Circuits" : "Wiring"}
    </button>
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
