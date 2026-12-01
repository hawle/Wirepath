// PROTOTYPE (throwaway): pieces the three variants share: the Circuit card (drag to assign,
// reorder Feeder / Hub links, reorder and split chains, pins), the toolbar, the Warnings list,
// the switch-gang links in the inspector and the plan notices.
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { sessionStore, useSession } from "../session/store.ts";
import type { TChain, TCircuit, TDevice, THop, Topology } from "./topology.ts";
import { actions, moveItem, useTopology, useWiring, wiringStore } from "./wiringStore.ts";
import s from "./wiring.module.css";

/* ---------- drag and drop ---------- */

export const devType = (kind: string) => `application/x-wp-dev-${kind}`;
export const hopType = (circuitId: string) => `application/x-wp-hop-${circuitId}`;
export const chainType = (circuitId: string, boxId: string) => `application/x-wp-ch-${circuitId}|${boxId}`.toLowerCase();

export function startDrag(e: DragEvent, entries: Record<string, string>) {
  for (const [k, v] of Object.entries(entries)) e.dataTransfer.setData(k, v);
  const dev = Object.entries(entries).find(([k]) => k.startsWith("application/x-wp-dev-"));
  wiringStore.getState().set({ dragId: dev?.[1] ?? null });
  e.dataTransfer.effectAllowed = "move";
  e.stopPropagation();
}

/** A drop target that lights up while something it accepts is over it. */
export function useDrop(accepts: string[], onDrop: (type: string, value: string) => void) {
  const [over, setOver] = useState(false);
  const match = (e: DragEvent) => accepts.find((a) => e.dataTransfer.types.includes(a.toLowerCase()));
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (match(e) === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        const m = match(e);
        setOver(false);
        if (m === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        onDrop(m, e.dataTransfer.getData(m));
      },
    },
  };
}

/** Assign-to-Circuit drop: sockets onto socket Circuits, lights onto light Circuits. */
export function useCircuitDrop(c: TCircuit) {
  const accepts = c.kind === "lights" ? [devType("light")] : c.kind === "sockets" ? [devType("socket")] : [];
  return useDrop(accepts, (_t, id) => actions.assign(id, c.id));
}

/* ---------- selection helpers ---------- */

export function selectDevice(t: Topology, id: string, reveal = true) {
  const dev = t.devices.get(id);
  sessionStore.getState().select([{ kind: "device", id }]);
  if (dev !== undefined) {
    if (reveal) sessionStore.getState().reveal(dev.at);
    if (dev.circuitId !== null) wiringStore.getState().set({ focus: dev.circuitId });
  }
}

export function useSelectedDeviceId(): string | null {
  return useSession((st) => (st.selection.length === 1 && st.selection[0]!.kind === "device" ? st.selection[0]!.id : null));
}

export const circuitHover = (id: string) => ({
  onMouseEnter: () => wiringStore.getState().set({ hover: id }),
  onMouseLeave: () => wiringStore.getState().set({ hover: null }),
});

/* ---------- small pieces ---------- */

export function PinTag({ title, onUnpin }: { title: string; onUnpin: () => void }) {
  return (
    <button type="button" className={s.pin} title={`${title}. Click to unpin: the tool proposes again.`} onClick={(e) => { e.stopPropagation(); onUnpin(); }}>
      <PinIcon /> Pinned
    </button>
  );
}

export function PinIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M3 1h4l-.6 3L8 5.5H5.6V9L5 9.6 4.4 9V5.5H2L3.6 4z" fill="currentColor" />
    </svg>
  );
}

export function boxName(t: Topology, boxId: string): string {
  const b = t.boxes.get(boxId);
  return b === undefined ? "?" : `${b.roomName} box${b.user ? " (placed)" : ""}`;
}

export function controlsText(t: Topology, ch: TChain): string {
  if (ch.controls.length === 0) return "No switch";
  return ch.controls.map((c) => `${t.devices.get(c.switchId)?.name ?? "?"}${(t.devices.get(c.switchId)?.gangs ?? 1) > 1 ? ` gang ${c.gang}` : ""}`).join(" and ");
}

/* ---------- the Circuit card (variants A and B) ---------- */

export function CircuitCard({ t, c, defaultOpen = false }: { t: Topology; c: TCircuit; defaultOpen?: boolean }) {
  const focus = useWiring((st) => st.focus);
  const [open, setOpen] = useState(defaultOpen);
  const on = focus === c.id;
  useEffect(() => {
    if (on) setOpen(true);
  }, [on]);
  const drop = useCircuitDrop(c);
  const chainPinned = c.hops.some((h) => h.chains.some((ch) => ch.pinned));
  const devCount = c.deviceIds.filter((id) => t.devices.get(id)?.kind !== "switch").length;
  return (
    <div className={`${s.circuit} ${on ? s.circuitOn : ""} ${drop.over ? s.dropOk : ""}`} {...drop.props} {...circuitHover(c.id)}>
      <div
        className={s.circuitHead}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => { setOpen(!open || !on); wiringStore.getState().set({ focus: on && open ? null : c.id }); }}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); } }}
      >
        <span className={s.label}>{c.label}</span>
        <span className={s.name}>{c.name}</span>
        {(c.orderPinned || chainPinned) && <PinTag title="Order or chains changed by you" onUnpin={() => actions.unpinCircuit(c.id)} />}
        <span className={s.muted}>{devCount}</span>
      </div>
      {open && (
        <div className={s.hop}>
          <span className={s.muted} style={{ padding: "0 8px" }}>
            {c.kind === "direct" ? "Direct connection" : c.kind === "dedicated" ? "Dedicated circuit" : `${c.cross} mm²`}
            {c.user && (
              <>
                {" "}
                <button type="button" className={s.iconBtn} onClick={() => actions.deleteCircuit(c.id)}>Delete circuit</button>
              </>
            )}
          </span>
          {c.directDeviceId !== null && (
            <div className={s.hopHead}>
              <span className={s.cableKind}>Cable</span>
              <span>Board to {t.devices.get(c.directDeviceId)?.name}</span>
            </div>
          )}
          {c.hops.length === 0 && c.directDeviceId === null && (
            <p className={s.hint} style={{ padding: "0 8px" }}>Empty. Drag {c.kind === "lights" ? "lights" : "sockets"} here from another circuit.</p>
          )}
          {c.hops.map((hop, i) => (
            <HopRow key={hop.boxId} t={t} c={c} hop={hop} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}

export function HopRow({ t, c, hop, index }: { t: Topology; c: TCircuit; hop: THop; index: number }) {
  const order = c.hops.map((h) => h.boxId);
  const move = (to: number) => actions.setOrder(c.id, moveItem(order, index, to));
  const drop = useDrop([hopType(c.id)], (_t, from) => actions.setOrder(c.id, moveItem(order, order.indexOf(from), index)));
  return (
    <div {...drop.props} className={drop.over ? s.dropOk : undefined}>
      <div
        className={`${s.hopHead} ${s.drag}`}
        draggable
        onDragStart={(e) => startDrag(e, { [hopType(c.id)]: hop.boxId })}
        tabIndex={0}
        title="Drag to change the order the circuit visits its boxes"
      >
        <span className={s.cableKind}>{hop.kind === "feeder" ? "Feeder" : "Hub link"}</span>
        <span className={s.grow}>{boxName(t, hop.boxId)}</span>
        <button type="button" className={s.iconBtn} disabled={index === 0} aria-label="Earlier" onClick={() => move(index - 1)}>↑</button>
        <button type="button" className={s.iconBtn} disabled={index === c.hops.length - 1} aria-label="Later" onClick={() => move(index + 2)}>↓</button>
      </div>
      {hop.chains.map((ch, ci) => (
        <ChainBlock key={ch.key} t={t} c={c} hop={hop} chain={ch} index={ci} />
      ))}
      {hop.switchIds.length > 0 && (
        <div className={s.chain}>
          {hop.switchIds.map((id) => (
            <DeviceRow key={id} t={t} dev={t.devices.get(id)!} prefix="Switch cable" />
          ))}
        </div>
      )}
    </div>
  );
}

function ChainBlock({ t, c, hop, chain, index }: { t: Topology; c: TCircuit; hop: THop; chain: TChain; index: number }) {
  const all = hop.chains.map((ch) => ch.deviceIds);
  const type = chainType(c.id, hop.boxId);
  const sockets = chain.kind === "socket";
  const reorder = (fromId: string, beforeId: string | null, chainIdx: number) => {
    const next = all.map((ch) => ch.filter((x) => x !== fromId));
    const target = next[chainIdx]!;
    const at = beforeId === null ? target.length : target.indexOf(beforeId);
    target.splice(at < 0 ? target.length : at, 0, fromId);
    actions.setChains(c.id, hop.boxId, next);
  };
  const split = (at: number) => {
    const next = all.map((ch) => [...ch]);
    const tail = next[index]!.splice(at);
    next.splice(index + 1, 0, tail);
    actions.setChains(c.id, hop.boxId, next);
  };
  const join = () => {
    const next = all.map((ch) => [...ch]);
    next[index - 1]!.push(...next[index]!);
    next.splice(index, 1);
    actions.setChains(c.id, hop.boxId, next);
  };
  const endDrop = useDrop(sockets ? [type] : [], (_t, id) => reorder(id, null, index));
  return (
    <div className={s.chain}>
      <div className={s.chainHead}>
        <span>
          {sockets ? `Socket chain${hop.chains.length > 1 ? ` ${index + 1}` : ""}` : chain.kind === "light" ? `Light chain: ${controlsText(t, chain)}` : "Device"}
        </span>
        {sockets && index > 0 && <button type="button" className={s.iconBtn} onClick={join}>Join with chain {index}</button>}
      </div>
      {chain.deviceIds.map((id, i) => (
        <div key={id}>
          {sockets && i > 0 && (
            <div className={s.split}>
              <button type="button" onClick={() => split(i)} title="Split the chain here: the rest starts a new chain from the box">Split here</button>
            </div>
          )}
          <ChainItem t={t} id={id} type={sockets ? type : null} onDropBefore={(from) => reorder(from, id, index)} />
        </div>
      ))}
      {sockets && <div {...endDrop.props} className={endDrop.over ? s.dropOk : undefined} style={{ height: 6 }} />}
    </div>
  );
}

function ChainItem({ t, id, type, onDropBefore }: { t: Topology; id: string; type: string | null; onDropBefore: (from: string) => void }) {
  const drop = useDrop(type === null ? [] : [type], (_t, from) => from !== id && onDropBefore(from));
  return (
    <div {...drop.props} className={drop.over ? s.dropOk : undefined}>
      <DeviceRow t={t} dev={t.devices.get(id)!} extra={type === null ? {} : { [type]: id }} />
    </div>
  );
}

export function DeviceRow({ t, dev, prefix, extra = {} }: { t: Topology; dev: TDevice; prefix?: string; extra?: Record<string, string> }) {
  const sel = useSelectedDeviceId();
  const draggable = dev.kind === "socket" || dev.kind === "light";
  return (
    <div
      className={`${s.row} ${draggable ? s.drag : ""} ${sel === dev.id ? s.selected : ""}`}
      draggable={draggable}
      onDragStart={(e) => startDrag(e, { [devType(dev.kind)]: dev.id, ...extra })}
      onClick={() => selectDevice(t, dev.id, false)}
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && selectDevice(t, dev.id)}
    >
      {prefix !== undefined && <span className={s.cableKind}>{prefix}</span>}
      <span className={s.grow}>
        {dev.name} <span className={s.muted}>{dev.roomName}</span>
      </span>
      {dev.pinned && <PinTag title="Moved to this circuit by you" onUnpin={() => actions.unassign(dev.id)} />}
    </div>
  );
}

/* ---------- toolbar ---------- */

export function WiringToolbar({ t }: { t: Topology }) {
  const showAll = useWiring((st) => st.showAll);
  const placing = useWiring((st) => st.placingBox);
  return (
    <div className={s.toolbar}>
      <button type="button" className={s.btn} onClick={() => actions.newCircuit("sockets", t)}>New socket circuit</button>
      <button type="button" className={s.btn} onClick={() => actions.newCircuit("lights", t)}>New light circuit</button>
      <button type="button" className={s.btn} aria-pressed={placing !== null} onClick={() => wiringStore.getState().set({ placingBox: placing === null ? 2.5 : null, picking: null })}>
        Place box
      </button>
      <button type="button" className={s.btn} aria-pressed={showAll} onClick={() => wiringStore.getState().set({ showAll: !showAll })}>
        Show all on plan
      </button>
    </div>
  );
}

/* ---------- topology Warnings ---------- */

export function TopologyWarnings({ t, compact = false }: { t: Topology; compact?: boolean }) {
  if (t.warnings.length === 0) return compact ? null : <p className={s.hint}>No wiring warnings.</p>;
  return (
    <ul className={s.warnList} aria-label="Wiring warnings">
      {t.warnings.map((w, i) => (
        <li key={i}>
          <button type="button" className={s.warnRow} onClick={() => w.objectIds[0] !== undefined && selectDevice(t, w.objectIds[0])}>
            {w.message}
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- switch gang links (inspector, every variant) ---------- */

export function SwitchLinksSection() {
  const t = useTopology();
  const id = useSelectedDeviceId();
  const picking = useWiring((st) => st.picking);
  const [showOthers, setShowOthers] = useState(false);
  const sw = id === null ? undefined : t?.devices.get(id);
  if (t === null || sw === undefined || sw.kind !== "switch") return null;
  const allLights = [...t.devices.values()].filter((d) => d.kind === "light");
  const gangs = t.gangs.filter((g) => g.switchId === sw.id);
  const linked = new Set(gangs.flatMap((g) => g.lightIds));
  const near = allLights.filter((l) => l.spaceId === sw.spaceId || linked.has(l.id));
  const lights = showOthers ? allLights : near;
  return (
    <section className={s.sec} aria-label="Switch links">
      <div className={s.secHead}>
        <h2>Controls</h2>
        <span className={s.muted}>{t.circuits.find((c) => c.id === sw.circuitId)?.label ?? ""}</span>
      </div>
      <div className={s.gangs}>
        {gangs.map((g) => {
          const isPicking = picking?.switchId === sw.id && picking.gang === g.gang;
          const others = t.gangs.filter((o) => o.switchId !== sw.id && o.lightIds.some((l) => g.lightIds.includes(l)));
          return (
            <div key={g.gang} className={s.gang}>
              <div className={s.secHead}>
                <h3>{gangs.length > 1 ? `Gang ${g.gang}` : "Lights"}</h3>
                {g.pinned && <PinTag title="Links set by you" onUnpin={() => actions.unpinLink(sw.id, g.gang)} />}
              </div>
              {lights.map((l) => (
                <label key={l.id} className={s.check}>
                  <input
                    type="checkbox"
                    checked={g.lightIds.includes(l.id)}
                    onChange={(e) => actions.setLink(sw.id, g.gang, e.target.checked ? [...g.lightIds, l.id] : g.lightIds.filter((x) => x !== l.id))}
                  />
                  {l.name} <span className={s.muted}>{l.roomName}</span>
                </label>
              ))}
              {!showOthers && allLights.length > near.length && (
                <button type="button" className={s.iconBtn} style={{ justifySelf: "start" }} onClick={() => setShowOthers(true)}>
                  Lights in other rooms ({allLights.length - near.length})
                </button>
              )}
              <button type="button" className={s.btn} aria-pressed={isPicking} onClick={() => wiringStore.getState().set({ picking: isPicking ? null : { switchId: sw.id, gang: g.gang }, placingBox: null })}>
                {isPicking ? "Done picking" : "Pick lights on the map"}
              </button>
              {g.lightIds.length === 0 && <p className={s.hint} style={{ color: "var(--warn)" }}>This gang controls no light.</p>}
              {others.length > 0 && (
                <p className={s.hint}>
                  Two-way with {[...new Set(others.map((o) => t.devices.get(o.switchId)!.name + " in " + t.devices.get(o.switchId)!.roomName))].join(", ")}.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- notices on the plan while picking or placing ---------- */

export function PlanNotices() {
  const picking = useWiring((st) => st.picking);
  const placing = useWiring((st) => st.placingBox);
  useEffect(() => {
    if (picking === null && placing === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      wiringStore.getState().set({ picking: null, placingBox: null });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [picking, placing]);
  let body: ReactNode = null;
  if (picking !== null) body = null;
  if (placing !== null)
    body = (
      <>
        <span>Click a Wall to place a Room junction box, inside a room or outside on an exterior Wall.</span>
        <span className={s.toolbar}>
          {[1.5, 2.5].map((x) => (
            <button key={x} type="button" className={s.btn} aria-pressed={placing === x} onClick={() => wiringStore.getState().set({ placingBox: x })}>
              {x} mm²
            </button>
          ))}
        </span>
      </>
    );
  if (body === null) return null;
  return (
    <div className={s.notice} role="status">
      {body}
      <button type="button" className={s.iconBtn} onClick={() => wiringStore.getState().set({ picking: null, placingBox: null })}>Esc</button>
    </div>
  );
}

/** A user-placed box selected? Not selectable in the plan in this prototype; listed here with Remove. */
export function PlacedBoxes({ t }: { t: Topology }) {
  const placed = [...t.boxes.values()].filter((b) => b.user);
  if (placed.length === 0) return null;
  return (
    <div className={s.stackish}>
      {placed.map((b) => (
        <div key={b.id} className={s.row}>
          <span className={s.grow}>
            {b.roomName} box <span className={s.muted}>{b.cross} mm², placed by you</span>
          </span>
          <button type="button" className={s.iconBtn} onClick={() => actions.removeBox(b.id)}>Remove</button>
        </div>
      ))}
    </div>
  );
}
