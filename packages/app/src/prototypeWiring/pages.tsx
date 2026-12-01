// PROTOTYPE (throwaway, round 3): the Circuits tab (a card per Circuit, New / Edit dialog) and the
// Circuit diagram tab (the board's tree: Circuit, boxes in order, devices in chains; drag to insert
// with a hint; devices not on a Circuit listed on the left).
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { DeviceSymbol } from "../devices/symbols.tsx";
import { sessionStore, useSession } from "../session/store.ts";
import { MiniMap } from "./MiniMap.tsx";
import { boxName, chainType, controlsText, devType, hopType, PinTag, startDrag, SwitchLinksSection, useSelectedDeviceId } from "./parts.tsx";
import type { TCircuit, TDevice, THop, Topology } from "./topology.ts";
import { actions, moveItem, NO_EDITS_RESET, useTopology, useWiring, wiringStore, type MainTab } from "./wiringStore.ts";
import s from "./pages.module.css";

const go = (tab: MainTab) => wiringStore.getState().set({ tab, picking: null, placingBox: null });
const placeholderCable = (c: TCircuit) => `NYM-J 3x${c.cross}`;

/* ---------- a device symbol as an icon ---------- */

export function DeviceIcon({ dev, size = 22 }: { dev: TDevice; size?: number }) {
  const plan = useSession((st) => st.plan);
  const type = plan?.catalog.deviceTypes.find((d) => d.id === dev.type);
  if (type === undefined) return null;
  return (
    <svg className={s.icon} width={size} height={size} viewBox="-13 -27 26 28" aria-hidden="true">
      <DeviceSymbol type={type} gangs={dev.gangs} />
    </svg>
  );
}

/* =========================================================================================
 * Circuits tab: cards
 * ========================================================================================= */

export function CircuitsCardsPage() {
  const t = useTopology();
  const dialog = useWiring((st) => st.dialog);
  const edits = useWiring((st) => st.edits);
  const [q, setQ] = useState("");
  if (t === null) return null;
  const query = q.trim().toLowerCase();
  const shown = t.circuits.filter((c) => {
    if (query === "") return true;
    const text = [c.label, c.name, ...c.deviceIds.map((id) => `${t.devices.get(id)?.name} ${t.devices.get(id)?.roomName}`)].join(" ").toLowerCase();
    return text.includes(query);
  });
  const off = [...t.devices.values()].filter((d) => d.circuitId === null && d.kind !== "board");
  const changed = Object.keys(edits.assign).length + Object.keys(edits.order).length + Object.keys(edits.chains).length + Object.keys(edits.links).length + edits.userCircuits.length + Object.keys(edits.names).length;
  return (
    <div className={s.page}>
      <div className={s.toolbar}>
        <button type="button" className={s.primary} onClick={() => wiringStore.getState().set({ dialog: "new" })}>+ New circuit</button>
        <span className={s.hint}>{t.circuits.length} circuits, suggested from your devices{changed > 0 ? `; ${changed} changes by you are pinned` : ""}.</span>
        <span className={s.grow} />
        {changed > 0 && (
          <button type="button" className={s.quiet} onClick={() => wiringStore.getState().edit((e) => ({ ...NO_EDITS_RESET, userBoxes: e.userBoxes }))}>
            Back to suggestions
          </button>
        )}
        <input className={s.search} type="search" placeholder="Search circuit, room or device" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
      </div>
      <div className={s.scroll}>
        {off.length > 0 && (
          <div className={s.offBar}>
            <span>{off.length === 1 ? "1 device is" : `${off.length} devices are`} not on a circuit:</span>
            {off.map((d) => (
              <span key={d.id} className={s.offDev} title={`${d.name}, ${d.roomName}`}>
                <DeviceIcon dev={d} size={18} /> {d.name} <span className={s.muted}>{d.roomName}</span>
              </span>
            ))}
          </div>
        )}
        <div className={s.cards}>
          {shown.map((c) => (
            <CircuitCard key={c.id} t={t} c={c} />
          ))}
        </div>
      </div>
      {dialog !== null && <CircuitDialog t={t} circuitId={dialog === "new" ? null : dialog} />}
    </div>
  );
}

function CircuitCard({ t, c }: { t: Topology; c: TCircuit }) {
  const [over, setOver] = useState(false);
  const devices = c.deviceIds.map((id) => t.devices.get(id)!).filter((d) => d !== undefined);
  const rooms = [...new Set(devices.map((d) => d.roomName))];
  const warns = t.warnings.filter((w) => w.objectIds.some((id) => c.deviceIds.includes(id))).length;
  const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned)) || devices.some((d) => d.pinned);
  const accepts = c.kind === "lights" ? devType("light") : c.kind === "sockets" ? devType("socket") : null;
  const drop = {
    onDragOver: (e: DragEvent) => { if (accepts !== null && e.dataTransfer.types.includes(accepts)) { e.preventDefault(); setOver(true); } },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => { setOver(false); if (accepts === null) return; const id = e.dataTransfer.getData(accepts); if (id !== "") actions.assign(id, c.id); },
  };
  return (
    <article className={`${s.card} ${over ? s.cardOver : ""}`} {...drop}>
      <header className={s.cardHead}>
        <span className={s.code}>{c.label}</span>
        <h3>{c.name}</h3>
        {pinned && <span className={s.pinned} title="Has changes by you (pinned)">Pinned</span>}
        {warns > 0 && <span className={s.warn}>{warns === 1 ? "1 warning" : `${warns} warnings`}</span>}
      </header>
      <dl className={s.facts}>
        <dt>Cable</dt>
        <dd>{c.kind === "direct" ? `${placeholderCable(c)}, direct from the board` : `${placeholderCable(c)}, ${c.hops.length === 1 ? "1 junction box" : `${c.hops.length} junction boxes`}`}</dd>
        <dt>Rooms</dt>
        <dd>{rooms.length > 0 ? rooms.join(", ") : "None yet"}</dd>
      </dl>
      <div className={s.links}>
        <button type="button" onClick={() => wiringStore.getState().set({ dialog: c.id })}>Edit</button>
        <button type="button" onClick={() => { wiringStore.getState().set({ focus: c.id }); go("diagram"); }}>Circuit diagram ↗</button>
        <button type="button" onClick={() => { wiringStore.getState().set({ focus: c.id }); go("plan"); }}>Show on plan ↗</button>
      </div>
      <div className={s.symbols}>
        {devices.length === 0 && <span className={s.muted}>No devices. Edit to assign some, or drag a symbol here.</span>}
        {devices.map((d) => (
          <span
            key={d.id}
            className={`${s.sym} ${d.pinned ? s.symPinned : ""}`}
            title={`${d.name}, ${d.roomName}${d.pinned ? " (moved here by you)" : ""}`}
            draggable={d.kind === "socket" || d.kind === "light"}
            onDragStart={(e) => startDrag(e, { [devType(d.kind)]: d.id })}
          >
            <DeviceIcon dev={d} size={30} />
          </span>
        ))}
      </div>
    </article>
  );
}

/* ---------- New / Edit dialog ---------- */

function CircuitDialog({ t, circuitId }: { t: Topology; circuitId: string | null }) {
  const c = circuitId === null ? undefined : t.circuits.find((x) => x.id === circuitId);
  const [kind, setKind] = useState<"lights" | "sockets">(c?.kind === "lights" ? "lights" : "sockets");
  const [name, setName] = useState(c?.name ?? "");
  const [picked, setPicked] = useState<Set<string>>(new Set(c?.deviceIds.filter((id) => t.devices.get(id)?.kind !== "switch") ?? []));
  const [wide, setWide] = useState<Set<string>>(new Set());
  const [links, setLinks] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(t.gangs.map((g) => [`${g.switchId}:${g.gang}`, g.lightIds])),
  );
  const close = () => wiringStore.getState().set({ dialog: null });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const fixed = c !== undefined && (c.kind === "direct" || c.kind === "dedicated");
  const devKind = kind === "lights" ? "light" : "socket";
  const candidates = [...t.devices.values()].filter((d) => d.kind === devKind);
  const byRoom = new Map<string, TDevice[]>();
  for (const d of candidates) byRoom.set(d.roomName, [...(byRoom.get(d.roomName) ?? []), d]);
  const switches = [...t.devices.values()].filter((d) => d.kind === "switch" && t.gangs.some((g) => g.switchId === d.id && (links[`${g.switchId}:${g.gang}`] ?? []).some((l) => picked.has(l)) || d.circuitId === c?.id));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const save = () => {
    let id = c?.id;
    if (id === undefined) id = actions.newCircuit(kind, t, name.trim() === "" ? undefined : name.trim());
    else if (name.trim() !== "" && name.trim() !== c!.name) actions.rename(id, name.trim());
    if (!fixed) {
      for (const d of picked) if (t.devices.get(d)?.circuitId !== id) actions.assign(d, id);
      for (const d of c?.deviceIds ?? []) if (!picked.has(d) && t.devices.get(d)?.kind === devKind) actions.takeOff(d);
    }
    for (const g of t.gangs) {
      const k = `${g.switchId}:${g.gang}`;
      const next = links[k] ?? [];
      if (next.join() !== g.lightIds.join()) actions.setLink(g.switchId, g.gang, next);
    }
    wiringStore.getState().set({ focus: id });
    close();
  };

  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={s.dialog} role="dialog" aria-modal="true" aria-label={c === undefined ? "New circuit" : `Edit ${c.label}`}>
        <header className={s.dialogHead}>
          <h2>{c === undefined ? "New circuit" : `${c.label} ${c.name}`}</h2>
          <button type="button" className={s.quiet} onClick={close} aria-label="Close">Close</button>
        </header>
        <div className={s.dialogBody}>
          <section className={s.field}>
            <label htmlFor="cname">Name</label>
            <input id="cname" className={s.input} value={name} placeholder={kind === "lights" ? "e.g. Lights upstairs" : "e.g. Sockets office"} onChange={(e) => setName(e.target.value)} autoFocus />
          </section>
          {c === undefined && (
            <section className={s.field}>
              <span className={s.fieldLabel}>Kind</span>
              <span className={s.seg}>
                {(["sockets", "lights"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setPicked(new Set()); }}>
                    {k === "sockets" ? "Sockets" : "Lights"}
                  </button>
                ))}
              </span>
            </section>
          )}
          <section className={s.field}>
            <span className={s.fieldLabel}>Cable</span>
            <span>{c !== undefined ? placeholderCable(c) : kind === "lights" ? "NYM-J 3x1.5" : "NYM-J 3x2.5"} <span className={s.muted}>placeholder: cores and sizes come in Milestone 5</span></span>
          </section>
          {fixed ? (
            <p className={s.muted}>A {c!.kind === "direct" ? "direct connection" : "dedicated circuit"} serves one device: {t.devices.get(c!.deviceIds[0]!)?.name}.</p>
          ) : (
            <section className={s.field}>
              <span className={s.fieldLabel}>{kind === "lights" ? "Lights" : "Sockets"}</span>
              <div className={s.rooms}>
                {[...byRoom].map(([room, devs]) => (
                  <fieldset key={room} className={s.room}>
                    <legend>{room}</legend>
                    {devs.map((d) => {
                      const elsewhere = d.circuitId !== null && d.circuitId !== c?.id ? t.circuits.find((x) => x.id === d.circuitId)?.label : undefined;
                      return (
                        <label key={d.id} className={s.check}>
                          <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} />
                          <DeviceIcon dev={d} size={18} /> {d.name}
                          {elsewhere !== undefined && !picked.has(d.id) && <span className={s.muted}>on {elsewhere}</span>}
                          {d.circuitId === null && !picked.has(d.id) && <span className={s.warnText}>on no circuit</span>}
                        </label>
                      );
                    })}
                  </fieldset>
                ))}
              </div>
            </section>
          )}
          {kind === "lights" && !fixed && (
            <section className={s.field}>
              <span className={s.fieldLabel}>Switches</span>
              <p className={s.muted}>Which switch turns on which of this circuit's lights. Two switches on the same lights switch them two-way.</p>
              {switches.length === 0 && <p className={s.muted}>No switch controls these lights yet.</p>}
              {switches.flatMap((sw) =>
                t.gangs.filter((g) => g.switchId === sw.id).map((g) => {
                  const k = `${g.switchId}:${g.gang}`;
                  const on = links[k] ?? [];
                  return (
                    <div key={k} className={s.gangRow}>
                      <span className={s.gangName}>
                        <DeviceIcon dev={sw} size={18} /> {sw.name}, {sw.roomName}{sw.gangs > 1 ? `, gang ${g.gang}` : ""}
                      </span>
                      <span className={s.chips}>
                        {[...picked].map((lid) => t.devices.get(lid)!).filter((l) => l !== undefined && (wide.has(k) || l.spaceId === sw.spaceId || on.includes(l.id))).map((l) => (
                          <button key={l.id} type="button" className={s.chip} aria-pressed={on.includes(l.id)} onClick={() => setLinks({ ...links, [k]: on.includes(l.id) ? on.filter((x) => x !== l.id) : [...on, l.id] })}>
                            {l.name} <span className={s.muted}>{l.roomName}</span>
                          </button>
                        ))}
                        {!wide.has(k) && (
                          <button type="button" className={s.chip} onClick={() => setWide(new Set([...wide, k]))}>
                            Lights in other rooms
                          </button>
                        )}
                      </span>
                    </div>
                  );
                }),
              )}
            </section>
          )}
        </div>
        <footer className={s.dialogFoot}>
          {c?.user === true && <button type="button" className={s.danger} onClick={() => { actions.deleteCircuit(c.id); close(); }}>Delete circuit</button>}
          <span className={s.grow} />
          <button type="button" className={s.quiet} onClick={close}>Cancel</button>
          <button type="button" className={s.primary} onClick={save}>{c === undefined ? "Create" : "Save"}</button>
        </footer>
      </div>
    </div>
  );
}

/* =========================================================================================
 * Circuit diagram tab: the board's tree
 * ========================================================================================= */

type Sel = { kind: "circuit" | "box"; circuitId: string; boxId?: string } | null;

function hintAt(e: DragEvent, text: string) {
  wiringStore.getState().set({ hint: { text, x: e.clientX, y: e.clientY } });
}
const clearHint = () => wiringStore.getState().set({ hint: null });

export function DiagramPage() {
  const t = useTopology();
  const focus = useWiring((st) => st.focus);
  const [sel, setSel] = useState<Sel>(null);
  const deviceSel = useSelectedDeviceId();
  useEffect(() => {
    const end = () => clearHint();
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => { window.removeEventListener("dragend", end); window.removeEventListener("drop", end); };
  }, []);
  useEffect(() => {
    if (focus === null) return;
    document.querySelector(`[data-circuit-block="${focus}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  if (t === null) return null;
  const off = [...t.devices.values()].filter((d) => d.circuitId === null && d.kind !== "board");
  const pickCircuit = (id: string) => { sessionStore.getState().clearSelection(); setSel({ kind: "circuit", circuitId: id }); wiringStore.getState().set({ focus: id }); };
  const pickBox = (cid: string, boxId: string) => { sessionStore.getState().clearSelection(); setSel({ kind: "box", circuitId: cid, boxId }); wiringStore.getState().set({ focus: cid }); };
  const pickDevice = (id: string) => { setSel(null); sessionStore.getState().select([{ kind: "device", id }]); const c = t.devices.get(id)?.circuitId; if (c) wiringStore.getState().set({ focus: c }); };
  const active = deviceSel !== null ? null : sel;

  return (
    <div className={s.diagram}>
      <aside className={s.reconcile} aria-label="Not on a circuit">
        <h2>Not on a circuit</h2>
        <p className={s.info}>Devices on the plan that no circuit serves appear here. Drag one into the diagram.</p>
        {off.length === 0 ? (
          <p className={s.muted}>Every device is on a circuit.</p>
        ) : (
          <ul className={s.offList}>
            {off.map((d) => (
              <li key={d.id}>
                <button type="button" className={s.offItem} draggable onDragStart={(e) => startDrag(e, { [devType(d.kind)]: d.id })} onClick={() => pickDevice(d.id)}>
                  <DeviceIcon dev={d} size={18} /> {d.name} <span className={s.muted}>{d.roomName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <main className={s.canvas} aria-label="Circuit diagram" onClick={(e) => { if (e.target === e.currentTarget) { setSel(null); sessionStore.getState().clearSelection(); } }}>
        <div className={s.tree}>
          <div className={s.boardCol}>
            <div className={s.boardNode}>Main board <span className={s.muted}>{t.board?.roomName ?? "missing"}</span></div>
          </div>
          <div className={s.blocks}>
            {t.circuits.map((c) => (
              <CircuitBlock key={c.id} t={t} c={c} sel={active} deviceSel={deviceSel} onCircuit={pickCircuit} onBox={pickBox} onDevice={pickDevice} />
            ))}
          </div>
        </div>
      </main>
      <DiagramInspector t={t} sel={active} deviceSel={deviceSel} onClose={() => { setSel(null); sessionStore.getState().clearSelection(); }} />
    </div>
  );
}

function CircuitBlock({ t, c, sel, deviceSel, onCircuit, onBox, onDevice }: {
  t: Topology; c: TCircuit; sel: Sel; deviceSel: string | null;
  onCircuit: (id: string) => void; onBox: (cid: string, boxId: string) => void; onDevice: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  const accepts = c.kind === "lights" ? devType("light") : c.kind === "sockets" ? devType("socket") : null;
  const on = sel?.circuitId === c.id && sel.kind === "circuit";
  return (
    <section
      className={`${s.block} ${over ? s.blockOver : ""}`}
      data-circuit-block={c.id}
      onDragOver={(e) => {
        if (accepts === null || !e.dataTransfer.types.includes(accepts)) return;
        e.preventDefault();
        setOver(true);
        hintAt(e, `Into ${c.label}, its box in the device's room`);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); clearHint(); if (accepts === null) return; const id = e.dataTransfer.getData(accepts); if (id !== "") actions.assign(id, c.id); }}
    >
      <button type="button" className={`${s.node} ${s.circuitNode} ${on ? s.nodeSel : ""}`} onClick={() => onCircuit(c.id)}>
        <span className={s.code}>{c.label}</span> {c.name}
        <span className={s.nodeSub}>{c.kind === "direct" ? "Direct connection" : `${c.cross} mm²`}</span>
      </button>
      <div className={s.hops}>
        {c.directDeviceId !== null && (
          <div className={s.hop}>
            <span className={s.cableTag}>Direct</span>
            <DevChip t={t} id={c.directDeviceId} sel={deviceSel} onDevice={onDevice} />
          </div>
        )}
        {c.hops.length === 0 && c.directDeviceId === null && <div className={s.hop}><span className={s.muted}>Empty: drag {c.kind} here</span></div>}
        {c.hops.map((h, i) => (
          <HopLine key={h.boxId} t={t} c={c} hop={h} index={i} sel={sel} deviceSel={deviceSel} onBox={onBox} onDevice={onDevice} />
        ))}
      </div>
    </section>
  );
}

function HopLine({ t, c, hop, index, sel, deviceSel, onBox, onDevice }: {
  t: Topology; c: TCircuit; hop: THop; index: number; sel: Sel; deviceSel: string | null;
  onBox: (cid: string, boxId: string) => void; onDevice: (id: string) => void;
}) {
  const [over, setOver] = useState(false);
  const order = c.hops.map((h) => h.boxId);
  const on = sel?.kind === "box" && sel.circuitId === c.id && sel.boxId === hop.boxId;
  const type = chainType(c.id, hop.boxId);
  const all = hop.chains.map((ch) => ch.deviceIds);
  /** Put `id` before `beforeId` (or at the end of chain `chainIdx`); devices from another room only change Circuit. */
  const insert = (id: string, beforeId: string | null, chainIdx: number) => {
    const dev = t.devices.get(id);
    if (dev === undefined) return;
    if (dev.circuitId !== c.id) actions.assign(id, c.id);
    const box = t.boxes.get(hop.boxId)!;
    const sameRoom = dev.spaceId === box.spaceId;
    if (!sameRoom || dev.kind !== "socket") return;
    const next = all.map((ch) => ch.filter((x) => x !== id));
    const target = next[chainIdx] ?? (next[chainIdx] = []);
    const at = beforeId === null ? target.length : target.indexOf(beforeId);
    target.splice(at < 0 ? target.length : at, 0, id);
    actions.setChains(c.id, hop.boxId, next);
  };
  const sockets = hop.chains.some((ch) => ch.kind === "socket");
  return (
    <div
      className={`${s.hop} ${over ? s.hopOver : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(hopType(c.id))) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
        hintAt(e, `${index === 0 ? "Feeder" : "Hub link"}: before ${boxName(t, hop.boxId)}`);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!e.dataTransfer.types.includes(hopType(c.id))) return;
        e.preventDefault();
        e.stopPropagation();
        clearHint();
        const from = e.dataTransfer.getData(hopType(c.id));
        actions.setOrder(c.id, moveItem(order, order.indexOf(from), index));
      }}
    >
      <span className={s.cableTag}>{index === 0 ? "Feeder" : "Hub link"}</span>
      <button
        type="button"
        className={`${s.node} ${s.boxNode} ${on ? s.nodeSel : ""}`}
        draggable
        onDragStart={(e) => startDrag(e, { [hopType(c.id)]: hop.boxId })}
        onClick={() => onBox(c.id, hop.boxId)}
        title="Drag up or down to change the order the circuit visits its boxes"
      >
        {boxName(t, hop.boxId)}
      </button>
      <div className={s.chains}>
        {hop.chains.map((ch, ci) => (
          <span key={ch.key} className={s.chainLine}>
            {ch.kind === "light" && <span className={s.chainTag}>{controlsText(t, ch)}</span>}
            {sockets && hop.chains.length > 1 && <span className={s.chainTag}>Chain {ci + 1}</span>}
            {ch.deviceIds.map((id) => (
              <DevChip
                key={id}
                t={t}
                id={id}
                sel={deviceSel}
                onDevice={onDevice}
                drop={{
                  types: [devType("socket"), devType("light"), type],
                  hint: (devId) => {
                    const d = t.devices.get(devId);
                    const box = t.boxes.get(hop.boxId)!;
                    const where = d !== undefined && d.spaceId === box.spaceId && d.kind === "socket" ? `${boxName(t, hop.boxId)}, before ${t.devices.get(id)?.name}` : d !== undefined && d.spaceId === box.spaceId ? `${c.label}, ${boxName(t, hop.boxId)}` : `${c.label}, its box in ${d?.roomName ?? "the device's room"}`;
                    return `Into ${where}`;
                  },
                  onDrop: (devId) => insert(devId, id, ci),
                }}
              />
            ))}
          </span>
        ))}
        {hop.switchIds.length > 0 && (
          <span className={s.chainLine}>
            <span className={s.chainTag}>Switch cables</span>
            {hop.switchIds.map((id) => <DevChip key={id} t={t} id={id} sel={deviceSel} onDevice={onDevice} />)}
          </span>
        )}
      </div>
    </div>
  );
}

function DevChip({ t, id, sel, onDevice, drop }: {
  t: Topology; id: string; sel: string | null; onDevice: (id: string) => void;
  drop?: { types: string[]; hint: (devId: string) => string; onDrop: (devId: string) => void };
}) {
  const [over, setOver] = useState(false);
  const d = t.devices.get(id);
  if (d === undefined) return null;
  const match = (e: DragEvent) => drop?.types.find((ty) => e.dataTransfer.types.includes(ty.toLowerCase()));
  const dragging = (e: DragEvent) => e.dataTransfer.types.find((ty) => ty.startsWith("application/x-wp-dev-"));
  return (
    <button
      type="button"
      className={`${s.chip2} ${sel === id ? s.nodeSel : ""} ${over ? s.chipOver : ""} ${d.pinned ? s.chipPinned : ""}`}
      draggable={d.kind === "socket" || d.kind === "light"}
      onDragStart={(e) => startDrag(e, { [devType(d.kind)]: id })}
      onDragOver={(e) => {
        if (drop === undefined || match(e) === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
        // The dragged ID is not readable during dragover: the hint names the place, the drop decides.
        if (dragging(e) !== undefined) hintAt(e, drop.hint(wiringStore.getState().dragId ?? ""));
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const m = match(e);
        if (drop === undefined || m === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        clearHint();
        const devId = e.dataTransfer.getData(devType("socket")) || e.dataTransfer.getData(devType("light"));
        if (devId !== "" && devId !== id) drop.onDrop(devId);
      }}
      onClick={() => onDevice(id)}
      title={`${d.name}, ${d.roomName}`}
    >
      <DeviceIcon dev={d} size={16} /> {d.name} <span className={s.muted}>{d.roomName}</span>
    </button>
  );
}

/** The hint next to the pointer while dragging. */
export function DragHint() {
  const hint = useWiring((st) => st.hint);
  if (hint === null) return null;
  return (
    <div className={s.hintBubble} style={{ left: hint.x + 14, top: hint.y + 12 }} role="status">
      {hint.text}
    </div>
  );
}

/* ---------- the diagram's floating inspector ---------- */

function DiagramInspector({ t, sel, deviceSel, onClose }: { t: Topology; sel: Sel; deviceSel: string | null; onClose: () => void }) {
  let body: ReactNode = null;
  let title = "";
  if (deviceSel !== null) {
    const d = t.devices.get(deviceSel);
    if (d !== undefined) {
      title = `${d.name}, ${d.roomName}`;
      const c = t.circuits.find((x) => x.id === d.circuitId);
      const options = t.circuits.filter((x) => (d.kind === "socket" ? x.kind === "sockets" : d.kind === "light" ? x.kind === "lights" : false));
      const hop = c?.hops.find((h) => h.chains.some((ch) => ch.deviceIds.includes(d.id)));
      const chainIdx = hop?.chains.findIndex((ch) => ch.deviceIds.includes(d.id)) ?? -1;
      const pos = hop === undefined || chainIdx < 0 ? -1 : hop.chains[chainIdx]!.deviceIds.indexOf(d.id);
      body = (
        <>
          <div className={s.field}>
            <span className={s.fieldLabel}>Circuit</span>
            {options.length > 0 ? (
              <select className={s.input} value={d.circuitId ?? ""} onChange={(e) => (e.target.value === "" ? actions.takeOff(d.id) : actions.assign(d.id, e.target.value))}>
                <option value="">No circuit</option>
                {options.map((o) => <option key={o.id} value={o.id}>{o.label} {o.name}</option>)}
              </select>
            ) : (
              <span>{c === undefined ? "No circuit" : `${c.label} ${c.name}`}</span>
            )}
            {d.pinned && <PinTag title="Circuit set by you" onUnpin={() => actions.unassign(d.id)} />}
          </div>
          {hop !== undefined && <div className={s.field}><span className={s.fieldLabel}>Joined at</span><span>{boxName(t, hop.boxId)}</span></div>}
          {d.kind === "socket" && hop !== undefined && pos > 0 && c !== undefined && (
            <button type="button" className={s.quiet} onClick={() => {
              const next = hop.chains.map((ch) => [...ch.deviceIds]);
              next.splice(chainIdx + 1, 0, next[chainIdx]!.splice(pos));
              actions.setChains(c.id, hop.boxId, next);
            }}>
              Start a new chain here
            </button>
          )}
          {d.kind === "switch" && <SwitchLinksSection />}
          <MiniMap t={t} />
        </>
      );
    }
  } else if (sel?.kind === "circuit") {
    const c = t.circuits.find((x) => x.id === sel.circuitId);
    if (c !== undefined) {
      title = `${c.label} ${c.name}`;
      const pinned = c.orderPinned || c.hops.some((h) => h.chains.some((ch) => ch.pinned));
      body = (
        <>
          <div className={s.field}><span className={s.fieldLabel}>Cable</span><span>{placeholderCable(c)} <span className={s.muted}>placeholder</span></span></div>
          <div className={s.field}><span className={s.fieldLabel}>Boxes in order</span><span>{c.hops.map((h) => boxName(t, h.boxId)).join(", ") || "None"}</span></div>
          {pinned && <PinTag title="Order or chains set by you" onUnpin={() => actions.unpinCircuit(c.id)} />}
          <button type="button" className={s.quiet} onClick={() => { wiringStore.getState().set({ dialog: c.id }); go("circuits"); }}>Edit in Circuits</button>
          <MiniMap t={t} />
        </>
      );
    }
  } else if (sel?.kind === "box" && sel.boxId !== undefined) {
    const b = t.boxes.get(sel.boxId);
    const c = t.circuits.find((x) => x.id === sel.circuitId);
    if (b !== undefined && c !== undefined) {
      title = boxName(t, b.id);
      const i = c.hops.findIndex((h) => h.boxId === b.id);
      const order = c.hops.map((h) => h.boxId);
      body = (
        <>
          <div className={s.field}><span className={s.fieldLabel}>Junction box</span><span>{b.roomName}, {b.cross} mm², {b.user ? "placed by you" : "proposed above the door"}</span></div>
          <div className={s.field}><span className={s.fieldLabel}>On {c.label}</span><span>{i === 0 ? "Feeder from the board" : `Hub link from ${boxName(t, order[i - 1]!)}`}</span></div>
          <span className={s.seg}>
            <button type="button" disabled={i === 0} onClick={() => actions.setOrder(c.id, moveItem(order, i, i - 1))}>Earlier</button>
            <button type="button" disabled={i === order.length - 1} onClick={() => actions.setOrder(c.id, moveItem(order, i, i + 2))}>Later</button>
          </span>
          <p className={s.muted}>Move the box itself on the Plan tab or in 3D.</p>
          <MiniMap t={t} />
        </>
      );
    }
  }
  if (body === null) return null;
  return (
    <aside className={s.floatInsp} aria-label="Selected">
      <header className={s.dialogHead}>
        <h2>{title}</h2>
        <button type="button" className={s.quiet} onClick={onClose} aria-label="Close">Close</button>
      </header>
      <div className={s.inspBody}>{body}</div>
    </aside>
  );
}
