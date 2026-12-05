import { levelsByElevation } from "./levels.ts";
import { pointInRing } from "./geometry.ts";
import { compareIds } from "./ids.ts";
import type { Plan } from "./schema.ts";

/*
 * Waypoints (PRD #172 "App: drag and pin"): the lattice they sit on, a cable's Waypoints in route
 * order, where a new one goes in that order, and whether one sits in a Keep-out area.
 */

type P3 = { readonly x: number; readonly y: number; readonly z: number };
type Waypoint = Plan["waypoints"][number];

/** Waypoints sit on this plan lattice (mm). */
export const WAYPOINT_LATTICE_MM = 100;
/** A Waypoint this close (mm) to the attic cable plane is on it (the router's rule). */
const ON_PLANE_MM = 50;

const snap = (v: number) => Math.round(v / WAYPOINT_LATTICE_MM) * WAYPOINT_LATTICE_MM;

/** The point on the 100 mm plan lattice nearest `p`, at its height (whole mm). */
export const snapWaypoint = (p: P3): { x: number; y: number; z: number } => ({
  x: snap(p.x),
  y: snap(p.y),
  z: Math.round(p.z),
});

/** A cable's Waypoints in route order: the order its Route lists them in, then any others by id. */
export function cableWaypoints(plan: Plan, cableId: string): Waypoint[] {
  const byId = new Map(plan.waypoints.map((w) => [w.id, w]));
  const listed = (plan.routes.find((r) => r.cableId === cableId)?.waypointIds ?? []).flatMap((id) => {
    const w = byId.get(id);
    return w !== undefined && w.cableId === cableId ? [w] : [];
  });
  const rest = plan.waypoints
    .filter((w) => w.cableId === cableId && !listed.includes(w))
    .sort((a, b) => compareIds(a.id, b.id));
  return [...listed, ...rest];
}

/** A cable's saved route as one path (its Segments in order), or [] when it has none. */
export function cablePath(plan: Plan, cableId: string): P3[] {
  const r = plan.routes.find((x) => x.cableId === cableId);
  if (r === undefined) return [];
  const segments = new Map(plan.segments.map((s) => [s.id, s]));
  const path: P3[] = [];
  for (const id of r.segmentIds) {
    for (const p of segments.get(id)?.path ?? []) {
      const last = path[path.length - 1];
      if (last === undefined || last.x !== p.x || last.y !== p.y || last.z !== p.z) path.push(p);
    }
  }
  return path;
}

/** How far along a path (mm) the point of it nearest `p` lies. */
function along(path: readonly P3[], p: P3): number {
  let best = Infinity;
  let at = 0;
  let run = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const d = [b.x - a.x, b.y - a.y, b.z - a.z] as const;
    const length2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const length = Math.sqrt(length2);
    const t =
      length2 === 0
        ? 0
        : Math.max(0, Math.min(1, ((p.x - a.x) * d[0] + (p.y - a.y) * d[1] + (p.z - a.z) * d[2]) / length2));
    const off = Math.hypot(p.x - a.x - t * d[0], p.y - a.y - t * d[1], p.z - a.z - t * d[2]);
    if (off < best) {
      best = off;
      at = run + t * length;
    }
    run += length;
  }
  return at;
}

/**
 * Where a new Waypoint grabbed at `at` on the cable's saved route goes among its Waypoints (route
 * order): after every Waypoint that lies before `at` along the route. A cable with no route takes
 * it last.
 */
export function waypointSlot(plan: Plan, cableId: string, at: P3): number {
  const waypoints = cableWaypoints(plan, cableId);
  const path = cablePath(plan, cableId);
  if (path.length < 2) return waypoints.length;
  const s = along(path, at);
  return waypoints.filter((w) => along(path, w.position) < s).length;
}

/**
 * The Keep-out area a point lies in, or null: only on the attic cable plane of the top Level (the
 * attic is there, and so are its areas).
 */
export function keepOutAt(plan: Plan, p: P3): string | null {
  const top = levelsByElevation(plan).at(-1);
  if (top === undefined) return null;
  if (Math.abs(p.z - (top.elevationMm + top.atticCablePlaneMm)) > ON_PLANE_MM) return null;
  const area = plan.atticAreas.find(
    (a) => a.levelId === top.id && a.kind === "keep-out" && pointInRing(p, a.polygon),
  );
  return area?.id ?? null;
}
