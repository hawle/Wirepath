// PROTOTYPE (throwaway, round 6): the New / Edit circuit dialog, with graphics that guide.
//   1  Pick devices: a plan map (click to add or remove) beside the list by room.
//   2  Lights only: which switch turns on which light, as a grid (switches down, lights across).
//   Result strip: what gets wired, Board, Feeder, boxes, devices; recomputed live from the draft.
//   Footer: what Save changes (added, moved from another circuit, taken off).
import { useEffect, useMemo, useState } from "react";
import { useSession } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import { DeviceIcon } from "./pages.tsx";
import { computeTopology, UNASSIGNED, type TCircuit, type TDevice, type Topology, type WiringEdits } from "./topology.ts";
import { actions, useWiring, wiringStore } from "./wiringStore.ts";
import { boxName } from "./parts.tsx";
import s from "./dialog.module.css";

const DRAFT = "uc-draft";

export function CircuitDialog({ t, circuitId }: { t: Topology; circuitId: string | null }) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const edits = useWiring((st) => st.edits);
  const c = circuitId === null ? undefined : t.circuits.find((x) => x.id === circuitId);
  const fixed = c !== undefined && (c.kind === "direct" || c.kind === "dedicated");
  const [kind, setKind] = useState<"lights" | "sockets">(c?.kind === "lights" ? "lights" : "sockets");
  const [name, setName] = useState(c?.name ?? "");
  const devKind = kind === "lights" ? "light" : "socket";
  const initial = useMemo(() => new Set(c?.deviceIds.filter((id) => t.devices.get(id)?.kind === devKind) ?? []), [c, t, devKind]);
  const [picked, setPicked] = useState<Set<string>>(initial);
  const [links, setLinks] = useState<Record<string, string[]>>(() => Object.fromEntries(t.gangs.map((g) => [`${g.switchId}:${g.gang}`, g.lightIds])));
  const close = () => wiringStore.getState().set({ dialog: null });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // The draft as wiring edits, so the strip and the map show what Save would give.
  const targetId = c?.id ?? DRAFT;
  const draft: WiringEdits = useMemo(() => {
    const assign = { ...edits.assign };
    for (const id of picked) assign[id] = targetId;
    for (const id of initial) if (!picked.has(id)) assign[id] = UNASSIGNED;
    const userCircuits = c === undefined ? [...edits.userCircuits, { id: DRAFT, label: kind === "lights" ? "L0" : "S0", kind, groupId: kind === "lights" ? "g-lights" : "g-sockets-dry" }] : edits.userCircuits;
    return { ...edits, assign, userCircuits, links: { ...edits.links, ...links } };
  }, [edits, picked, initial, targetId, c, kind, links]);
  const preview = useMemo(() => (plan === null || levelId === null ? null : computeTopology(plan, levelId, draft)), [plan, levelId, draft]);
  const pc = preview?.circuits.find((x) => x.id === targetId);

  const candidates = [...t.devices.values()].filter((d) => d.kind === devKind);
  const byRoom = new Map<string, TDevice[]>();
  for (const d of candidates) byRoom.set(d.roomName, [...(byRoom.get(d.roomName) ?? []), d]);
  const added = [...picked].filter((id) => !initial.has(id));
  const moved = added.filter((id) => t.devices.get(id)?.circuitId != null);
  const removed = [...initial].filter((id) => !picked.has(id));

  const save = () => {
    let id = c?.id;
    if (id === undefined) id = actions.newCircuit(kind, t, name.trim() === "" ? undefined : name.trim());
    else if (name.trim() !== "" && name.trim() !== c!.name) actions.rename(id, name.trim());
    if (!fixed) {
      for (const d of added) actions.assign(d, id);
      for (const d of removed) actions.takeOff(d);
    }
    for (const g of t.gangs) {
      const next = links[`${g.switchId}:${g.gang}`] ?? [];
      if (next.join() !== g.lightIds.join()) actions.setLink(g.switchId, g.gang, next);
    }
    wiringStore.getState().set({ focus: id });
    close();
  };

  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={s.dialog} role="dialog" aria-modal="true" aria-label={c === undefined ? "New circuit" : `Edit ${c.label}`}>
        <header className={s.head}>
          <h2>{c === undefined ? "New circuit" : <><span className={s.code}>{c.label}</span> {c.name}</>}</h2>
          <button type="button" className={s.quiet} onClick={close}>Close</button>
        </header>

        <div className={s.body}>
          <div className={s.row2}>
            <label className={s.field}>
              <span className={s.label}>Name</span>
              <input className={s.input} value={name} placeholder={kind === "lights" ? "e.g. Lights upstairs" : "e.g. Sockets office"} onChange={(e) => setName(e.target.value)} autoFocus />
            </label>
            {c === undefined ? (
              <div className={s.field}>
                <span className={s.label}>Feeds</span>
                <span className={s.seg}>
                  {(["sockets", "lights"] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setPicked(new Set()); }}>
                      {k === "sockets" ? "Sockets" : "Lights"}
                    </button>
                  ))}
                </span>
              </div>
            ) : (
              <div className={s.field}>
                <span className={s.label}>Cable</span>
                <span>{`NYM-J 3x${c.cross}`} <span className={s.muted}>placeholder until Milestone 5</span></span>
              </div>
            )}
          </div>

          {preview !== null && <WiredStrip t={preview} c={pc} />}

          {fixed ? (
            <p className={s.muted}>This circuit serves one device, {t.devices.get(c!.deviceIds[0]!)?.name}, so there is nothing to pick.</p>
          ) : (
            <section className={s.step}>
              <div className={s.stepHead}>
                <span className={s.num}>1</span>
                <div>
                  <h3>Pick the {kind === "lights" ? "lights" : "sockets"} this circuit feeds</h3>
                  <p className={s.hint}>Click them on the plan or tick them in the list. Each one is on one circuit only, so picking one from another circuit moves it here.</p>
                </div>
              </div>
              <div className={s.pickGrid}>
                {preview !== null && <PickMap t={t} preview={preview} kind={devKind} picked={picked} targetId={targetId} onToggle={toggle} />}
                <div className={s.list}>
                  {[...byRoom].map(([room, devs]) => (
                    <div key={room} className={s.room}>
                      <span className={s.roomName}>{room}</span>
                      {devs.map((d) => {
                        const now = d.circuitId === null ? null : t.circuits.find((x) => x.id === d.circuitId);
                        const isHere = d.circuitId === c?.id && c !== undefined;
                        return (
                          <label key={d.id} className={s.check}>
                            <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} />
                            <DeviceIcon dev={d} size={18} />
                            <span>{d.name}</span>
                            {!isHere && now != null && <span className={picked.has(d.id) ? s.moveTag : s.muted}>{picked.has(d.id) ? `from ${now.label}` : `on ${now.label}`}</span>}
                            {now == null && !picked.has(d.id) && <span className={s.warnTag}>on no circuit</span>}
                          </label>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {kind === "lights" && !fixed && <SwitchGrid t={t} picked={picked} links={links} setLinks={setLinks} />}
        </div>

        <footer className={s.foot}>
          {c?.user === true && <button type="button" className={s.danger} onClick={() => { actions.deleteCircuit(c.id); close(); }}>Delete circuit</button>}
          <span className={s.changes}>
            {added.length + removed.length === 0 ? "No changes to the devices yet." : [
              added.length - moved.length > 0 ? `${added.length - moved.length} added` : "",
              moved.length > 0 ? `${moved.length} moved from other circuits` : "",
              removed.length > 0 ? `${removed.length} taken off (they go to Not on a circuit)` : "",
            ].filter(Boolean).join(", ") + "."}
          </span>
          <button type="button" className={s.quiet} onClick={close}>Cancel</button>
          <button type="button" className={s.primary} onClick={save}>{c === undefined ? "Create circuit" : "Save"}</button>
        </footer>
      </div>
    </div>
  );
}

/* ---------- what gets wired: Board, Feeder, boxes, devices ---------- */

function WiredStrip({ t, c }: { t: Topology; c: TCircuit | undefined }) {
  return (
    <section className={s.strip} aria-label="What gets wired">
      <div className={s.stripHead}>
        <h3>What gets wired</h3>
        <span className={s.hint}>Wirepath joins each room's devices in that room's junction box and runs one cable from box to box, starting at the board.</span>
      </div>
      <div className={s.flow}>
        <span className={s.boardPill}>Main board</span>
        {c === undefined || (c.hops.length === 0 && c.directDeviceId === null) ? (
          <>
            <span className={s.arrow} aria-hidden="true" />
            <span className={s.empty}>Nothing yet: pick devices below</span>
          </>
        ) : c.directDeviceId !== null ? (
          <>
            <span className={s.arrow} aria-hidden="true"><span className={s.arrowTag}>Direct cable</span></span>
            <DevPill t={t} id={c.directDeviceId} />
          </>
        ) : (
          c.hops.map((h, i) => (
            <span key={h.boxId} className={s.hopGroup}>
              <span className={`${s.arrow} ${i > 0 ? s.arrowHub : ""}`} aria-hidden="true"><span className={s.arrowTag}>{i === 0 ? "Feeder" : "Hub link"}</span></span>
              <span className={s.boxCard}>
                <span className={s.boxTitle}><span className={s.boxGlyph} aria-hidden="true" />{boxName(t, h.boxId)}</span>
                <span className={s.boxDevs}>
                  {h.chains.flatMap((ch) => ch.deviceIds).map((id) => <DevPill key={id} t={t} id={id} small />)}
                  {h.switchIds.map((id) => <DevPill key={id} t={t} id={id} small />)}
                </span>
              </span>
            </span>
          ))
        )}
      </div>
    </section>
  );
}

function DevPill({ t, id, small = false }: { t: Topology; id: string; small?: boolean }) {
  const d = t.devices.get(id);
  if (d === undefined) return null;
  return (
    <span className={small ? s.devPillSm : s.devPill} title={`${d.name}, ${d.roomName}`}>
      <DeviceIcon dev={d} size={small ? 16 : 18} />
      {small ? d.name : `${d.name}, ${d.roomName}`}
    </span>
  );
}

/* ---------- the plan: click to pick ---------- */

function PickMap({ t, preview, kind, picked, targetId, onToggle }: {
  t: Topology; preview: Topology; kind: string; picked: Set<string>; targetId: string; onToggle: (id: string) => void;
}) {
  const plan = useSession((st) => st.plan);
  const levelId = useSession((st) => st.activeLevelId);
  const [hover, setHover] = useState<string | null>(null);
  if (plan === null) return null;
  const rooms = plan.spaces.filter((sp) => sp.levelId === levelId && sp.kind !== "outdoor");
  const pts = rooms.flatMap((r) => (r.kind === "outdoor" ? [] : r.polygon.outline));
  if (pts.length === 0) return null;
  const pad = 900;
  const minX = Math.min(...pts.map((p) => p.x)) - pad, maxX = Math.max(...pts.map((p) => p.x)) + pad;
  const minY = Math.min(...pts.map((p) => p.y)) - pad, maxY = Math.max(...pts.map((p) => p.y)) + pad;
  const u = (maxX - minX) / 420;
  const c = preview.circuits.find((x) => x.id === targetId);
  const at = (id: string): Point => preview.boxes.get(id)?.at ?? preview.devices.get(id)!.at;
  const lines: { a: Point; b: Point; k: "feed" | "chain" }[] = [];
  if (c !== undefined && preview.board !== null) {
    c.hops.forEach((h, i) => {
      lines.push({ a: i === 0 ? preview.board!.at : at(c.hops[i - 1]!.boxId), b: at(h.boxId), k: "feed" });
      for (const ch of h.chains) {
        let from = at(h.boxId);
        for (const id of ch.deviceIds) { lines.push({ a: from, b: at(id), k: "chain" }); from = at(id); }
      }
    });
  }
  const hoverDev = hover === null ? undefined : t.devices.get(hover);
  return (
    <div className={s.mapWrap}>
      <svg className={s.map} viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} role="img" aria-label="Plan: click a device to pick it">
        {rooms.map((r) => r.kind === "outdoor" ? null : (
          <g key={r.id}>
            <path className={s.mRoom} d={`M${r.polygon.outline.map((p) => `${p.x} ${p.y}`).join("L")}Z`} />
            <text className={s.mName} fontSize={u * 11} x={r.polygon.outline.reduce((a, p) => a + p.x, 0) / r.polygon.outline.length} y={r.polygon.outline.reduce((a, p) => a + p.y, 0) / r.polygon.outline.length}>{r.name}</text>
          </g>
        ))}
        {lines.map((l, i) => <line key={i} className={l.k === "feed" ? s.mFeed : s.mChain} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} />)}
        {c?.hops.map((h) => <rect key={h.boxId} className={s.mBox} x={at(h.boxId).x - u * 5} y={at(h.boxId).y - u * 5} width={u * 10} height={u * 10} />)}
        {preview.board !== null && <rect className={s.mBoard} x={preview.board.at.x - u * 7} y={preview.board.at.y - u * 7} width={u * 14} height={u * 14} />}
        {[...t.devices.values()].filter((d) => d.kind === kind).map((d) => {
          const on = picked.has(d.id);
          return (
            <g key={d.id} className={s.mDevG} onClick={() => onToggle(d.id)} onMouseEnter={() => setHover(d.id)} onMouseLeave={() => setHover(null)}>
              <circle className={s.mHit} cx={d.at.x} cy={d.at.y} r={u * 12} />
              <circle className={on ? s.mDevOn : s.mDev} cx={d.at.x} cy={d.at.y} r={u * 6} />
              {on && <path className={s.mTick} d={`M${d.at.x - u * 3} ${d.at.y}l${u * 2} ${u * 2}l${u * 4} ${-u * 4}`} />}
            </g>
          );
        })}
      </svg>
      <div className={s.legend}>
        <span><i className={s.lgOn} /> on this circuit</span>
        <span><i className={s.lgOff} /> not on it</span>
        <span><i className={s.lgBox} /> junction box</span>
        <span><i className={s.lgBoard} /> main board</span>
      </div>
      <p className={s.mapHint}>{hoverDev !== undefined ? `${hoverDev.name}, ${hoverDev.roomName}: click to ${picked.has(hoverDev.id) ? "take it off" : "add it"}` : "Click a dot to add or remove that device."}</p>
    </div>
  );
}

/* ---------- step 2: switches down, lights across ---------- */

function SwitchGrid({ t, picked, links, setLinks }: { t: Topology; picked: Set<string>; links: Record<string, string[]>; setLinks: (l: Record<string, string[]>) => void }) {
  const lights = [...picked].map((id) => t.devices.get(id)!).filter((l) => l !== undefined);
  const rooms = new Set(lights.map((l) => l.spaceId));
  const gangs = t.gangs.filter((g) => rooms.has(t.devices.get(g.switchId)!.spaceId) || (links[`${g.switchId}:${g.gang}`] ?? []).some((l) => picked.has(l)));
  return (
    <section className={s.step}>
      <div className={s.stepHead}>
        <span className={s.num}>2</span>
        <div>
          <h3>Which switch turns on which light</h3>
          <p className={s.hint}>Tick a box where a switch turns a light on. Two switches ticked for the same light switch it from both places.</p>
        </div>
      </div>
      {lights.length === 0 ? (
        <p className={s.muted}>Pick lights in step 1 first.</p>
      ) : gangs.length === 0 ? (
        <p className={s.warnTag}>No switch in these rooms yet. Place one on the Plan tab.</p>
      ) : (
        <div className={s.gridWrap}>
          <table className={s.grid}>
            <thead>
              <tr>
                <th scope="col" className={s.corner}>Switch</th>
                {lights.map((l) => (
                  <th key={l.id} scope="col">
                    <span className={s.colHead}><DeviceIcon dev={l} size={16} />{l.name}<span className={s.muted}>{l.roomName}</span></span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {gangs.map((g) => {
                const k = `${g.switchId}:${g.gang}`;
                const on = links[k] ?? [];
                const sw = t.devices.get(g.switchId)!;
                return (
                  <tr key={k} className={on.length === 0 ? s.rowWarn : undefined}>
                    <th scope="row">
                      <span className={s.rowHead}><DeviceIcon dev={sw} size={16} />{sw.name}{sw.gangs > 1 ? `, gang ${g.gang}` : ""}<span className={s.muted}>{sw.roomName}</span></span>
                      {on.length === 0 && <span className={s.warnTag}>turns on nothing</span>}
                    </th>
                    {lights.map((l) => (
                      <td key={l.id}>
                        <input
                          type="checkbox"
                          aria-label={`${sw.name} ${sw.roomName} turns on ${l.name} ${l.roomName}`}
                          checked={on.includes(l.id)}
                          onChange={() => setLinks({ ...links, [k]: on.includes(l.id) ? on.filter((x) => x !== l.id) : [...on, l.id] })}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {lights.some((l) => !gangs.some((g) => (links[`${g.switchId}:${g.gang}`] ?? []).includes(l.id))) && (
            <p className={s.warnTag}>Lights without a tick have no switch.</p>
          )}
        </div>
      )}
    </section>
  );
}
