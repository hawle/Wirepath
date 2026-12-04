// PROTOTYPE (throwaway, #163): the drag itself, shared by 2D and 3D. Plan millimetres throughout;
// the views only turn the pointer into a plan point at the drag's height.
import type { Point } from "../view/matrix.ts";
import { commitPins, pinsStore, type Drag } from "./pins.ts";
import { sessionStore } from "../session/store.ts";
import { circuitColour, computeRoutes, type CableRun, type P3, type RouteResult } from "./routes.ts";
import { routesStore } from "./routesStore.ts";
import type { Topology } from "./topology.ts";

const GRID = 100;
const snap = (v: number) => Math.round(v / GRID) * GRID;
/** Release within this of the route without the Waypoint removes it. */
const REMOVE_MM = 220;

/** Length along the cable's path (plan x/y only) to the point nearest p. */
function along(c: CableRun, p: Point): number {
  let best = Infinity,
    at = 0,
    run = 0;
  for (let i = 1; i < c.path.length; i++) {
    const a = c.path[i - 1]!,
      b = c.path[i]!;
    const dx = b.x - a.x,
      dy = b.y - a.y,
      l = Math.hypot(dx, dy);
    const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (l * l)));
    const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) + (l === 0 ? 1 : 0);
    if (d < best) {
      best = d;
      at = run + t * l;
    }
    run += l;
  }
  return at;
}

/** Where a new Waypoint grabbed at p goes in the cable's list. */
function insertIndex(c: CableRun, p: Point): number {
  const s = along(c, p);
  return c.waypoints.filter((w) => along(c, w) < s).length;
}

/** The via points either side of Waypoint slot `index` (inserting = the Waypoint isn't there yet). */
function neighbours(c: CableRun, index: number, inserting: boolean, z: number): { from: P3; to: P3 } {
  const atZ = c.path.filter((p) => p.z === z);
  const first = atZ[0] ?? c.path[0]!;
  const last = atZ.at(-1) ?? c.path.at(-1)!;
  const from = index > 0 ? c.waypoints[index - 1]! : first;
  const nextIndex = inserting ? index : index + 1;
  const to = nextIndex < c.waypoints.length ? c.waypoints[nextIndex]! : last;
  return { from: { ...from, z }, to: { ...to, z } };
}

/** Distance from p to the x-then-y leg from a to b (the fake router's shape). */
function toLeg(p: Point, a: Point, b: Point): number {
  const seg = (s: Point, e: Point) => {
    const dx = e.x - s.x,
      dy = e.y - s.y,
      l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - s.x) * dx + (p.y - s.y) * dy) / l));
    return Math.hypot(p.x - s.x - t * dx, p.y - s.y - t * dy);
  };
  const corner = { x: b.x, y: a.y };
  return Math.min(seg(a, corner), seg(corner, b));
}

/** Start dragging a run (or one cable on it) from the grabbed point: each cable gets a new Waypoint. */
export function startRunDrag(r: RouteResult, t: Topology, cableIds: string[], grabbed: Point, z: number) {
  const cables = cableIds.map((id) => r.cables.find((c) => c.id === id)!).filter(Boolean);
  if (cables.length === 0) return;
  const at = { x: snap(grabbed.x), y: snap(grabbed.y) };
  const drag: Drag = {
    kind: "waypoint",
    keys: cables.map((c) => c.key),
    existing: null,
    boxId: null,
    z,
    at,
    bands: cables.map((c) => ({ ...neighbours(c, insertIndex(c, grabbed), true, z), colour: circuitColour(t, c.circuitId) })),
    willRemove: false,
  };
  pinsStore.getState().set({ drag, selectedPin: null });
  routesStore.getState().set({ hoverCable: null });
  dragCables = cables;
  grabbedAt = grabbed;
}

/** Start dragging an existing Waypoint (shared by every cable pinned at that spot, or just `onlyKey`). */
export function startWaypointDrag(r: RouteResult, t: Topology, at: P3, onlyKey: string | null) {
  const hits = r.cables.flatMap((c) =>
    c.waypoints.flatMap((w, index) => (w.x === at.x && w.y === at.y && w.z === at.z && (onlyKey === null || c.key === onlyKey) ? [{ c, index }] : [])),
  );
  if (hits.length === 0) return;
  const drag: Drag = {
    kind: "waypoint",
    keys: hits.map((h) => h.c.key),
    existing: hits.map((h) => ({ key: h.c.key, index: h.index })),
    boxId: null,
    z: at.z,
    at: { x: at.x, y: at.y },
    bands: hits.map((h) => ({ ...neighbours(h.c, h.index, false, at.z), colour: circuitColour(t, h.c.circuitId) })),
    willRemove: false,
  };
  // The route each cable would take without this Waypoint: dropping near it removes the Waypoint.
  const ps = pinsStore.getState();
  const without: Record<string, P3[]> = {};
  for (const [k, list] of Object.entries(ps.waypoints)) {
    const next = drag.keys.includes(k) ? list.filter((w) => !(w.x === at.x && w.y === at.y && w.z === at.z)) : list;
    if (next.length > 0) without[k] = next;
  }
  const ss = sessionStore.getState();
  const alt = computeRoutes(ss.plan!, ss.activeLevelId!, t, { waypoints: without, boxAt: ps.boxAt });
  plainPaths = hits.map((h) => (alt.cables.find((c) => c.key === h.c.key)?.path ?? []).filter((p) => p.z === at.z));
  pinsStore.getState().set({ drag, selectedPin: at });
  dragCables = hits.map((h) => h.c);
  grabbedAt = at;
}

export function startBoxDrag(r: RouteResult, boxId: string) {
  const b = r.boxes.find((x) => x.id === boxId);
  if (b === undefined) return;
  const ends = r.cables.filter((c) => c.from === boxId || c.to === boxId);
  pinsStore.getState().set({
    drag: { kind: "box", keys: [], existing: null, boxId, z: b.at.z, at: { x: b.at.x, y: b.at.y }, bands: [], willRemove: false },
    selectedPin: null,
  });
  dragCables = ends;
  grabbedAt = b.at;
}

let dragCables: CableRun[] = [];
let plainPaths: P3[][] = [];
const toPolyline = (p: Point, line: P3[]) => {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, toLeg(p, line[i - 1]!, line[i]!));
  return best;
};
let grabbedAt: Point = { x: 0, y: 0 };

/** Pointer moved to plan point p (at the drag's height). */
export function moveDrag(p: Point) {
  const s = pinsStore.getState();
  const d = s.drag;
  if (d === null) return;
  const at = { x: snap(p.x), y: snap(p.y) };
  if (at.x === d.at.x && at.y === d.at.y) return;
  const willRemove = d.existing !== null && plainPaths.length > 0 && plainPaths.every((line) => toPolyline(at, line) < REMOVE_MM);
  s.set({ drag: { ...d, at, willRemove } });
}

/** Release: write the pins (one undo step, fake re-route). A click without movement does nothing. */
export function endDrag(): boolean {
  const s = pinsStore.getState();
  const d = s.drag;
  if (d === null) return false;
  const moved = Math.hypot(d.at.x - grabbedAt.x, d.at.y - grabbedAt.y) >= GRID / 2;
  if (!moved && !d.willRemove) {
    // A click: a Waypoint stays picked (Delete removes it); a run or box click just picks.
    s.set({ drag: null });
    if (d.existing !== null) routesStore.getState().set({ inspOpen: true });
    return false;
  }
  if (d.kind === "box") {
    commitPins("Moved the box (pinned)", { boxAt: { ...s.boxAt, [d.boxId!]: d.at } });
    return true;
  }
  const wp: P3 = { x: d.at.x, y: d.at.y, z: d.z };
  const waypoints = { ...s.waypoints };
  if (d.existing !== null) {
    for (const e of d.existing) {
      const list = [...(waypoints[e.key] ?? [])];
      if (d.willRemove) list.splice(e.index, 1);
      else list[e.index] = wp;
      if (list.length === 0) delete waypoints[e.key];
      else waypoints[e.key] = list;
    }
    commitPins(d.willRemove ? "Removed a Waypoint" : "Moved a Waypoint", { waypoints });
    pinsStore.getState().set({ selectedPin: d.willRemove ? null : wp });
  } else {
    for (const c of dragCables) {
      const list = [...c.waypoints];
      list.splice(insertIndex(c, grabbedAt), 0, wp);
      waypoints[c.key] = list;
    }
    commitPins(dragCables.length === 1 ? "Pinned the cable (Waypoint)" : `Pinned ${dragCables.length} cables (Waypoint)`, { waypoints });
    pinsStore.getState().set({ selectedPin: wp });
  }
  // The new Waypoint is picked: the Inspector lists the cables pinned through it.
  if (!d.willRemove) routesStore.getState().set({ picked: null, inspOpen: true });
  return true;
}

export let repick: { at: P3; keys: string[] } | null = null;
export function takeRepick() {
  const x = repick;
  repick = null;
  return x;
}

/** The Waypoint markers: one per spot, with the cables pinned there. */
export function waypointSpots(r: RouteResult, visible: (c: CableRun) => boolean) {
  const spots = new Map<string, { at: P3; cables: CableRun[]; indices: number[] }>();
  for (const c of r.cables) {
    if (!visible(c)) continue;
    c.waypoints.forEach((w, i) => {
      const k = `${w.x},${w.y},${w.z}`;
      const s = spots.get(k) ?? { at: w, cables: [], indices: [] };
      s.cables.push(c);
      s.indices.push(i);
      spots.set(k, s);
    });
  }
  return [...spots.values()];
}

/** The runs a handle can sit on: horizontal (attic or wall-zone), long enough to grab. */
export const draggableRun = (st: { a: P3; b: P3 }) => st.a.z === st.b.z && Math.hypot(st.a.x - st.b.x, st.a.y - st.b.y) >= 300;
export const midOf = (st: { a: P3; b: P3 }): P3 => ({ x: snap((st.a.x + st.b.x) / 2), y: snap((st.a.y + st.b.y) / 2), z: st.a.z });
