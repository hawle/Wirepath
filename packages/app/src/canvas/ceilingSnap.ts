import type { Point } from "../view/matrix.ts";
import type { SnapGuide, SnapResult } from "./snapping.ts";

/** What a ceiling device snaps to: the room's centre and the x or y of the other devices. */
export interface CeilingTargets {
  /** The centre of the room the device is in, if it is in one. */
  readonly centre: Point | null;
  /** The plan positions of the other devices on the Level. */
  readonly others: readonly Point[];
  /** How near a target must be, in plan mm (a fixed number of pixels at the current zoom). */
  readonly radiusMm: number;
  /** Alt is held: no snapping. */
  readonly off: boolean;
}

/** The value of `values` nearest to `v` within `radius`, or null. */
function nearest(v: number, values: readonly number[], radius: number): number | null {
  let best: number | null = null;
  for (const candidate of values) {
    if (
      Math.abs(candidate - v) <= radius &&
      (best === null || Math.abs(candidate - v) < Math.abs(best - v))
    ) {
      best = candidate;
    }
  }
  return best;
}

/**
 * Where a ceiling device lands: on the room centre when the pointer is within reach of it, else
 * lined up with the x and/or y of another device (a dashed guide runs through each device it
 * lines up with), else the pointer on whole millimetres. Pure; plan mm.
 */
export function snapCeiling(point: Point, { centre, others, radiusMm, off }: CeilingTargets): SnapResult {
  const free: SnapResult = {
    point: { x: Math.round(point.x), y: Math.round(point.y) },
    kind: null,
    also: null,
    angle: null,
    guides: [],
  };
  if (off) return free;
  if (centre !== null && Math.hypot(point.x - centre.x, point.y - centre.y) <= radiusMm) {
    return { ...free, point: { x: Math.round(centre.x), y: Math.round(centre.y) }, kind: "centre" };
  }
  const x = nearest(
    point.x,
    others.map((o) => o.x),
    radiusMm,
  );
  const y = nearest(
    point.y,
    others.map((o) => o.y),
    radiusMm,
  );
  if (x === null && y === null) return free;
  const snapped = { x: Math.round(x ?? free.point.x), y: Math.round(y ?? free.point.y) };
  const guides: SnapGuide[] = [];
  if (x !== null) guides.push({ a: { x, y: others.find((o) => o.x === x)!.y }, b: snapped });
  if (y !== null) guides.push({ a: { x: others.find((o) => o.y === y)!.x, y }, b: snapped });
  return { ...free, point: snapped, kind: "lineup", guides };
}
