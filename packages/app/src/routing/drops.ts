import {
  cablePath,
  dropEnds,
  onAtticPlane,
  type DrillPoint,
  type DropEnd,
  type Plan,
} from "@wirepath/engine";
import { circuitColors } from "../circuits/colors.ts";
import type { Band, P3 } from "./pins.ts";
import type { RoutePick } from "./routePick.ts";

export type { DropEnd };

/*
 * Drag Drops, Drill points and Room junction boxes (#191), the pure part: where the Drill point
 * handles are (the engine's `dropEnds` says which cable ends each one moves) (a ring around
 * a picked box), what a press takes, and the dashed band while dragging. The engine owns the edits
 * (`moveDrop`, `moveBoxTo`, `unpinBox`) and the routes; this only reads them for the views.
 */

type Pt = { readonly x: number; readonly y: number };
type Box = Plan["boxes"][number];

/** A Drill point that can move: dragging it moves the Drop of each of `ends`. */
export interface DropHandle {
  readonly key: string;
  /** The Drill point, at ceiling height. */
  readonly at: P3;
  readonly ends: readonly DropEnd[];
  /** A box's Drill point: drawn as a ring around the picked box (the box's middle moves the box). */
  readonly boxId: string | null;
}

const samePlan = (a: Pt, b: Pt) => a.x === b.x && a.y === b.y;

/**
 * The Drill point handles (Variant A): the picked Drill point, or the Drill point of the picked
 * Drop; with a cable isolated, each of that cable's movable Drill points for it alone; for a
 * picked box, the Drill point its own Drop rises through, as a ring around the box.
 */
export function dropHandles(
  plan: Plan,
  drills: readonly DrillPoint[],
  picked: RoutePick | null,
  isolatedCable: string | null,
  hiddenCircuits: readonly string[],
): DropHandle[] {
  if (picked === null) return [];
  const hidden = new Set(plan.cables.filter((c) => hiddenCircuits.includes(c.circuitId)).map((c) => c.id));
  const handle = (d: DrillPoint, only: (e: DropEnd) => boolean, boxId: string | null = null) => {
    const ends = dropEnds(plan, d).filter((e) => !hidden.has(e.cableId) && only(e));
    return ends.length === 0 ? [] : [{ key: d.id, at: d.position, ends, boxId }];
  };
  if (isolatedCable !== null)
    return drills
      .filter((d) => d.cableIds.includes(isolatedCable))
      .flatMap((d) => handle(d, (e) => e.cableId === isolatedCable));
  switch (picked.kind) {
    case "drill": {
      const d = drills.find((x) => x.id === picked.id);
      return d === undefined ? [] : handle(d, () => true);
    }
    case "run": {
      if (plan.segments.find((s) => s.id === picked.segmentId)?.kind !== "drop") return [];
      const d = drills.find(
        (x) =>
          x.kind === "ceiling" &&
          samePlan(x.position, picked.a) &&
          picked.cableIds.some((id) => x.cableIds.includes(id)),
      );
      return d === undefined ? [] : handle(d, (e) => picked.cableIds.includes(e.cableId));
    }
    case "box": {
      const box = plan.boxes.find((b) => b.id === picked.id);
      if (box === undefined) return [];
      const atBox = (e: DropEnd) => {
        const c = plan.cables.find((x) => x.id === e.cableId);
        return (e.end === "from" ? c?.from : c?.to) === box.id;
      };
      const own = drills
        .map((d) => ({ d, ends: dropEnds(plan, d).filter(atBox) }))
        .filter((x) => x.ends.length > 0)
        .sort(
          (p, q) =>
            Math.hypot(p.d.position.x - box.position.x, p.d.position.y - box.position.y) -
            Math.hypot(q.d.position.x - box.position.x, q.d.position.y - box.position.y),
        )[0];
      return own === undefined ? [] : handle(own.d, atBox, box.id);
    }
    default:
      return [];
  }
}

/** How near a press must be (screen px in 2D, mm off the ray in 3D) to take each part. */
export interface DropReach {
  /** The picked box's middle (moves the box). */
  readonly box: number;
  /** The ring around it (moves its Drill point), out to this. */
  readonly ring: number;
  /** A Drill point handle not under a box. */
  readonly drill: number;
}
export const DROP_REACH_PX: DropReach = { box: 7, ring: 18, drill: 10 };
export const DROP_REACH_MM: DropReach = { box: 140, ring: 360, drill: 200 };

/**
 * What a press takes, given how far (`off`) it is from a point: the picked box's middle, then the
 * ring around it or a Drill point handle. Null when none.
 */
export function dropHitAt(
  handles: readonly DropHandle[],
  box: Box | null,
  off: (p: P3) => number,
  reach: DropReach,
): { readonly box: Box } | { readonly drop: DropHandle } | null {
  if (box !== null && off(box.position) <= reach.box) return { box };
  for (const h of handles) {
    const ring = h.boxId === null ? null : box?.id === h.boxId ? box : null;
    if (ring !== null ? off(ring.position) <= reach.ring : off(h.at) <= reach.drill) return { drop: h };
  }
  return null;
}

/**
 * The dashed band of a Drop drag, per cable end: from the end (box or device) to the new hole,
 * then up to where the route meets the attic.
 */
export function dropBands(plan: Plan, ends: readonly DropEnd[]): Band[] {
  const colors = circuitColors(plan);
  return ends.flatMap(({ cableId, end }) => {
    const cable = plan.cables.find((c) => c.id === cableId);
    const path = cablePath(plan, cableId);
    if (cable === undefined || path.length < 2) return [];
    const ordered = end === "from" ? path : [...path].reverse();
    const attic = ordered.find((p) => onAtticPlane(plan, p.z));
    if (attic === undefined) return [];
    return [{ from: ordered[0]!, to: attic, color: colors.get(cable.circuitId) ?? "currentColor" }];
  });
}

/** The boxes the user moved (`moved`): they show a pin dot. */
export const movedBoxes = (plan: Plan): Box[] => plan.boxes.filter((b) => b.moved === true);

/**
 * How far (plan mm) `p` is from the holes a path passes at height `z` (its vertical pieces through
 * it): a moved Drop dragged back onto the hole its cable would take without it is put back.
 */
export function distanceToHoles(p: Pt, path: readonly P3[], z: number): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    if (samePlan(a, b) && Math.min(a.z, b.z) <= z && Math.max(a.z, b.z) >= z && a.z !== b.z)
      best = Math.min(best, Math.hypot(p.x - a.x, p.y - a.y));
  }
  return best;
}
