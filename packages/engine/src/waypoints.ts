import { levelsByElevation } from "./levels.ts";
import { pointInRing } from "./geometry.ts";
import { compareIds } from "./ids.ts";
import type { DrillPoint } from "./routing/route.ts";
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

/** A cable's saved route as one path (its Route legs in order), or [] when it has none. */
export function cablePath(plan: Plan, cableId: string): P3[] {
  const r = plan.routes.find((x) => x.cableId === cableId);
  if (r === undefined) return [];
  const routeLegs = new Map(plan.routeLegs.map((s) => [s.id, s]));
  const path: P3[] = [];
  for (const id of r.legIds) {
    for (const p of routeLegs.get(id)?.path ?? []) {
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

/** A height (absolute mm) on the attic cable plane of the top Level, where the attic is. */
export function onAtticPlane(plan: Plan, z: number): boolean {
  const top = levelsByElevation(plan).at(-1);
  return top !== undefined && Math.abs(z - (top.elevationMm + top.atticCablePlaneMm)) <= ON_PLANE_MM;
}

/**
 * Where a Waypoint dropped at `p` goes: on the attic plane, the nearest 100 mm lattice point; on a
 * wall zone, first onto the nearest Wall face of the Level at that height (the router finds a
 * Waypoint only on a room face there), then onto the lattice.
 */
export function placeWaypoint(plan: Plan, p: P3): { x: number; y: number; z: number } {
  if (onAtticPlane(plan, p.z)) return snapWaypoint(p);
  const level = levelsByElevation(plan)
    .filter((l) => p.z >= l.elevationMm && p.z <= l.elevationMm + l.ceilingHeightMm + ON_PLANE_MM)
    .at(-1);
  let best: { x: number; y: number; d: number } | null = null;
  for (const f of plan.wallFaces) {
    if (f.levelId !== level?.id) continue;
    const dx = f.b.x - f.a.x;
    const dy = f.b.y - f.a.y;
    const length2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - f.a.x) * dx + (p.y - f.a.y) * dy) / length2));
    const at = { x: f.a.x + t * dx, y: f.a.y + t * dy };
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (best === null || d < best.d) best = { ...at, d };
  }
  return snapWaypoint(best === null ? p : { x: best.x, y: best.y, z: p.z });
}

/**
 * The Keep-out area a point lies in, or null: only on the attic cable plane of the top Level (the
 * attic is there, and so are its areas).
 */
export function keepOutAt(plan: Plan, p: P3): string | null {
  const top = levelsByElevation(plan).at(-1);
  if (top === undefined || !onAtticPlane(plan, p.z)) return null;
  const area = plan.atticAreas.find(
    (a) => a.levelId === top.id && a.kind === "keep-out" && pointInRing(p, a.polygon),
  );
  return area?.id ?? null;
}

/** One cable end whose Drop rises through a Drill point (a moved Drop's ceiling Waypoint records it). */
export interface DropEnd {
  readonly cableId: string;
  readonly end: "from" | "to";
}

const samePlan = (a: { x: number; y: number }, b: { x: number; y: number }) => a.x === b.x && a.y === b.y;

/** The ceiling the attic sits on (absolute mm): the top Level's. */
function atticCeiling(plan: Plan): { levelId: string; z: number } | null {
  const top = levelsByElevation(plan).at(-1);
  return top === undefined ? null : { levelId: top.id, z: top.elevationMm + top.ceilingHeightMm };
}

/**
 * The cable ends whose Drop rises through a ceiling Drill point into the attic: per cable, `from`
 * when the Drop comes before its attic run, `to` when after. A ceiling light's own Drop (it moves
 * with the light) and holes in a lower Level's ceiling have none.
 */
export function dropEnds(
  plan: Plan,
  drill: Pick<DrillPoint, "kind" | "surfaceId" | "position" | "cableIds">,
): DropEnd[] {
  const ceiling = atticCeiling(plan);
  if (drill.kind !== "ceiling" || ceiling === null || drill.surfaceId !== ceiling.levelId) return [];
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const cables = new Map(plan.cables.map((c) => [c.id, c]));
  return drill.cableIds.flatMap((cableId): DropEnd[] => {
    const cable = cables.get(cableId);
    if (cable === undefined) return [];
    const path = cablePath(plan, cableId);
    const attic = path.flatMap((p, i) => (onAtticPlane(plan, p.z) ? [i] : []));
    if (attic.length === 0) return [];
    // The vertical piece through the hole.
    const piece = path.findIndex((p, i) => {
      const q = path[i + 1];
      return (
        q !== undefined &&
        samePlan(p, drill.position) &&
        samePlan(q, drill.position) &&
        Math.min(p.z, q.z) <= drill.position.z &&
        Math.max(p.z, q.z) >= drill.position.z &&
        p.z !== q.z
      );
    });
    if (piece < 0) return [];
    const end = piece < attic[0]! ? "from" : piece >= attic.at(-1)! ? "to" : null;
    if (end === null) return [];
    const terminal = devices.get(end === "from" ? cable.from : cable.to);
    if (terminal?.mount === "ceiling") return [];
    return [{ cableId, end }];
  });
}
