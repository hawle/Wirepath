import {
  cablePath,
  cableWaypoints,
  keepOutAt,
  levelsByElevation,
  waypointSlot,
  type Plan,
} from "@wirepath/engine";
import { circuitColors } from "../circuits/colors.ts";
import { levelHeights } from "./routeLines.ts";
import type { RoutePick } from "./routePick.ts";

/*
 * Drag and pin (#190), the pure part: where the ◆ Waypoints and the ⊕ run handles are, what the
 * dashed band runs between, and what a press hits. The engine owns the edits, the Waypoint order
 * and the Keep-out test; this only reads them for the views.
 */

export type P3 = { readonly x: number; readonly y: number; readonly z: number };
type Pt = { readonly x: number; readonly y: number };

/** A ◆ in the colour of a ceiling-height or Keep-out Waypoint: red. */
export const KEEP_OUT_RED = "#e5484d";
/** A Waypoint whose cable is gone has no Circuit colour. */
export const NO_CABLE_GREY = "#94a3b8";
/** A run shorter than this (plan mm) gets no handle: there is nothing to grab. */
export const MIN_RUN_MM = 300;

/** One ◆: every Waypoint at one spot (one per cable pinned there). */
export interface WaypointSpot {
  readonly key: string;
  readonly at: P3;
  readonly waypointIds: readonly string[];
  /** The cables pinned there that still exist. */
  readonly cableIds: readonly string[];
  readonly color: string;
  /** In a Keep-out area: the ◆ is red (the cables raise Route through keep-out). */
  readonly keepOut: boolean;
}

const spotKey = (p: P3) => `${p.x},${p.y},${p.z}`;
export const sameSpot = (a: P3, b: P3) => a.x === b.x && a.y === b.y && a.z === b.z;

/**
 * The ◆ Waypoints, one per spot: on a Level (its floor up to the next Level's) when `levelId` is
 * given, else all. A spot whose cables are all in hidden Circuits is left out; a Waypoint whose
 * cable is gone is always shown (grey) so it can be deleted.
 */
export function waypointSpots(
  plan: Plan,
  hiddenCircuits: readonly string[],
  levelId?: string,
): WaypointSpot[] {
  const heights = levelId === undefined ? null : levelHeights(plan, levelId);
  const cables = new Map(plan.cables.map((c) => [c.id, c]));
  const colors = circuitColors(plan);
  const spots = new Map<string, { at: P3; waypointIds: string[]; cableIds: string[] }>();
  for (const w of plan.waypoints) {
    if (heights !== null && (w.position.z < heights.low || w.position.z >= heights.high)) continue;
    const key = spotKey(w.position);
    let spot = spots.get(key);
    if (spot === undefined) spots.set(key, (spot = { at: w.position, waypointIds: [], cableIds: [] }));
    spot.waypointIds.push(w.id);
    if (cables.has(w.cableId)) spot.cableIds.push(w.cableId);
  }
  const out: WaypointSpot[] = [];
  for (const [key, s] of spots) {
    const circuits = s.cableIds.map((id) => cables.get(id)!.circuitId);
    const shown = circuits.filter((c) => !hiddenCircuits.includes(c));
    if (circuits.length > 0 && shown.length === 0) continue;
    const keepOut = keepOutAt(plan, s.at) !== null;
    const color = keepOut ? KEEP_OUT_RED : (colors.get(shown[0] ?? "") ?? NO_CABLE_GREY);
    out.push({ key, at: s.at, waypointIds: s.waypointIds, cableIds: s.cableIds, color, keepOut });
  }
  return out;
}

/** A ⊕ handle on a run: dragging it pins `cableIds` there. */
export interface RunHandle {
  readonly key: string;
  /** Its middle, on the 100 mm lattice, at the run's height. */
  readonly at: P3;
  readonly a: P3;
  readonly b: P3;
  readonly cableIds: readonly string[];
}

const snap = (v: number) => Math.round(v / 100) * 100;
const middle = (a: P3, b: P3): P3 => ({ x: snap((a.x + b.x) / 2), y: snap((a.y + b.y) / 2), z: a.z });
const planLength = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

/**
 * A run a handle can sit on: an attic or wall-zone run, level and long enough to grab. Drops,
 * Device stubs and a ceiling light's short run up to the plane have none.
 */
export const draggableRun = (kind: string | undefined, a: P3, b: P3): boolean =>
  (kind === "attic" || kind === "wall-zone") && a.z === b.z && planLength(a, b) >= MIN_RUN_MM;

/**
 * The run handles (Variant A): one on the picked run for its shown cables; or, with a cable
 * isolated from the Inspector, one on each of that cable's own runs, for it alone.
 */
export function runHandles(
  plan: Plan,
  picked: RoutePick | null,
  isolatedCable: string | null,
  hiddenCircuits: readonly string[],
): RunHandle[] {
  if (picked === null) return [];
  const cables = new Map(plan.cables.map((c) => [c.id, c]));
  const shown = (id: string) => {
    const c = cables.get(id);
    return c !== undefined && !hiddenCircuits.includes(c.circuitId);
  };
  const segments = new Map(plan.segments.map((s) => [s.id, s]));
  if (isolatedCable !== null) {
    if (!shown(isolatedCable)) return [];
    const route = plan.routes.find((r) => r.cableId === isolatedCable);
    return (route?.segmentIds ?? []).flatMap((id) => {
      const s = segments.get(id);
      if (s === undefined) return [];
      return s.path.flatMap((b, i) => {
        const a = s.path[i - 1];
        if (a === undefined || !draggableRun(s.kind, a, b)) return [];
        return [{ key: `${id}:${i}`, at: middle(a, b), a, b, cableIds: [isolatedCable] }];
      });
    });
  }
  if (picked.kind !== "run") return [];
  const ids = picked.cableIds.filter(shown);
  if (ids.length === 0 || !draggableRun(segments.get(picked.segmentId)?.kind, picked.a, picked.b)) return [];
  return [{ key: picked.segmentId, at: middle(picked.a, picked.b), a: picked.a, b: picked.b, cableIds: ids }];
}

/** Handles on a Level (2D): those whose run lies at its heights. */
export function handlesOnLevel(plan: Plan, handles: readonly RunHandle[], levelId: string): RunHandle[] {
  const heights = levelHeights(plan, levelId);
  return heights === null ? [] : handles.filter((h) => h.at.z >= heights.low && h.at.z < heights.high);
}

/** The dashed band of one cable while dragging: from the pin (or route end) before to the one after. */
export interface Band {
  readonly from: P3;
  readonly to: P3;
  readonly color: string;
}

/** A height this close (mm) to the drag's is the drag's plane. */
const ON_PLANE_MM = 60;

/** The route's first and last points on the drag's plane (else its ends). */
function planeEnds(path: readonly P3[], z: number): [P3 | undefined, P3 | undefined] {
  const on = path.filter((p) => Math.abs(p.z - z) <= ON_PLANE_MM);
  return [on[0] ?? path[0], on.at(-1) ?? path.at(-1)];
}

/**
 * The bands for a drag: per cable, from the Waypoint (or the route's first point on the plane)
 * before the dragged one to the one after. For a new Waypoint, `grabbedAt` (on the route) says
 * where it goes; for a moved one, `waypointIds` names it.
 */
export function dragBands(
  plan: Plan,
  cableIds: readonly string[],
  z: number,
  where: { readonly grabbedAt: P3 } | { readonly waypointIds: readonly string[] },
): Band[] {
  const colors = circuitColors(plan);
  return cableIds.flatMap((cableId) => {
    const cable = plan.cables.find((c) => c.id === cableId);
    if (cable === undefined) return [];
    const waypoints = cableWaypoints(plan, cableId);
    const [first, last] = planeEnds(cablePath(plan, cableId), z);
    let before: number;
    let after: number;
    if ("grabbedAt" in where) {
      const slot = waypointSlot(plan, cableId, where.grabbedAt);
      [before, after] = [slot - 1, slot];
    } else {
      const index = waypoints.findIndex((w) => where.waypointIds.includes(w.id));
      if (index < 0) return [];
      [before, after] = [index - 1, index + 1];
    }
    const from = waypoints[before]?.position ?? first;
    const to = waypoints[after]?.position ?? last;
    if (from === undefined || to === undefined) return [];
    return [{ from, to, color: colors.get(cable.circuitId) ?? "currentColor" }];
  });
}

/** The Level whose attic cable plane the point is on, else whether it is in a wall zone: for labels. */
export function planeOf(plan: Plan, z: number): "attic" | "wall-zone" | "ceiling" {
  const top = levelsByElevation(plan).at(-1);
  if (top !== undefined && Math.abs(z - (top.elevationMm + top.atticCablePlaneMm)) <= 50) return "attic";
  const ceiling = plan.levels.some((l) => Math.abs(z - (l.elevationMm + l.ceilingHeightMm)) <= 50);
  return ceiling ? "ceiling" : "wall-zone";
}

function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The point of a→b nearest p (plan). */
export function nearestOnSegment(p: Pt, a: P3, b: P3): P3 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return { x: a.x + t * dx, y: a.y + t * dy, z: a.z };
}

/** The plan distance from p to a path's pieces on the plane at height z (all of it when none are). */
export function distanceToPath(p: Pt, path: readonly P3[], z: number): number {
  const pieces: [P3, P3][] = [];
  for (let i = 1; i < path.length; i++) pieces.push([path[i - 1]!, path[i]!]);
  const level = pieces.filter(
    ([a, b]) => Math.abs(a.z - z) <= ON_PLANE_MM && Math.abs(b.z - z) <= ON_PLANE_MM,
  );
  const use = level.length > 0 ? level : pieces;
  return Math.min(Infinity, ...use.map(([a, b]) => distanceToSegment(p, a, b)));
}

/** How near (screen pixels) a press must be to take a ◆ or a handle: about the size they are drawn. */
export const PIN_REACH_PX = { waypoint: 8, handle: 10 } as const;

/** What a press at `point` (plan mm, `scale` px per mm) takes: a run handle first, then a ◆. */
export function pinHitAt(
  handles: readonly RunHandle[],
  spots: readonly WaypointSpot[],
  point: Pt,
  scale: number,
): { readonly handle: RunHandle } | { readonly spot: WaypointSpot } | null {
  const near = (at: Pt, px: number) => Math.hypot(point.x - at.x, point.y - at.y) <= px / scale;
  const handle = handles.find((h) => near(h.at, PIN_REACH_PX.handle));
  if (handle !== undefined) return { handle };
  const spot = spots.find((s) => near(s.at, PIN_REACH_PX.waypoint));
  return spot === undefined ? null : { spot };
}
