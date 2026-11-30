import type { Plan } from "./schema.ts";

type Point = { x: number; y: number };

/** Below this clear height (mm) nobody gets in: no access. */
export const NO_ACCESS_BELOW_MM = 500;
/** From the no-access height up to this one (mm) there is room to crawl; above it, to walk. */
export const CRAWL_BELOW_MM = 1200;

export type HeadroomBand = "none" | "crawl" | "walk";

/** The band a Headroom (mm) falls in: below 0.5 m no access, 0.5 to 1.2 m crawl, above 1.2 m walk. */
export function headroomBand(headroomMm: number): HeadroomBand {
  if (headroomMm < NO_ACCESS_BELOW_MM) return "none";
  return headroomMm < CRAWL_BELOW_MM ? "crawl" : "walk";
}

/** Distance from `p` to the segment `a`-`b`, in mm. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The Eave faces of a Level that exist as Wall faces of it, as segments. */
export function eaveSegments(plan: Plan, levelId: string): { a: Point; b: Point }[] {
  const ids = new Set(plan.levels.find((l) => l.id === levelId)?.roof?.eaveWallFaceIds ?? []);
  return plan.wallFaces.filter((f) => f.levelId === levelId && ids.has(f.id));
}

/**
 * The Headroom of a Level as a function of a point, with the roof and its Eave faces read once:
 * for a roof's many points (the 3D roof grid) instead of `headroomAt` at each. It gives exactly
 * what `headroomAt` gives. Null where `headroomAt` is null everywhere: the Level has no roof, or
 * a gable roof has no Eave faces.
 */
export function headroomFunction(plan: Plan, levelId: string): ((point: Point) => number) | null {
  const roof = plan.levels.find((l) => l.id === levelId)?.roof;
  if (roof === undefined) return null;
  const knee = roof.kneeWallMm;
  if (roof.kind === "flat") return () => knee;
  const eaves = eaveSegments(plan, levelId);
  if (eaves.length === 0) return null;
  const tan = Math.tan((roof.pitchDegrees * Math.PI) / 180);
  return (point) => {
    let distance = Infinity;
    for (const f of eaves) distance = Math.min(distance, distanceToSegment(point, f.a, f.b));
    return knee + tan * distance;
  };
}

/**
 * The Headroom at a point of a Level, in mm: the clear height between the attic cable plane and
 * the underside of the roof. A gable roof is the Knee wall height plus tan(pitch) times the
 * distance to the nearest Eave face; a flat roof is the Knee wall height everywhere. Null where
 * nothing defines it: the Level has no roof, or a gable roof has no Eave faces.
 */
export function headroomAt(plan: Plan, levelId: string, point: Point): number | null {
  return headroomFunction(plan, levelId)?.(point) ?? null;
}
