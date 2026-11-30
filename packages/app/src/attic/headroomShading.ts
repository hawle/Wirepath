import {
  buildingFootprint,
  CRAWL_BELOW_MM,
  NO_ACCESS_BELOW_MM,
  eaveSegments,
  headroomBand,
  type HeadroomBand,
  type Plan,
} from "@wirepath/engine";
import type { Bounds, Point } from "../view/matrix.ts";

/**
 * What the Headroom shading draws, as a few numbers instead of a grid of cells. On a gable roof
 * the Headroom depends only on the distance to the nearest Eave face, so each band is a stretch
 * of distances: within `noAccessRadiusMm` of an Eave face is below 0.5 m, within `crawlRadiusMm`
 * (and beyond the first) is 0.5 to 1.2 m, the rest is above 1.2 m. A flat roof is one band
 * everywhere. The cost grows with the number of Eave faces, not with the area, so it is cheap to
 * redo after every committed edit.
 */
export type HeadroomShading = {
  /** The shaded area: the building's rooms and Wall bands on the Level, as polygons. */
  readonly footprint: readonly (readonly Point[])[];
  readonly bounds: Bounds;
} & (
  | { readonly kind: "uniform"; readonly band: HeadroomBand }
  | {
      readonly kind: "eaves";
      readonly eaves: readonly { readonly a: Point; readonly b: Point }[];
      /** Within this distance of an Eave face the Headroom is below 0.5 m (0: nowhere). */
      readonly noAccessRadiusMm: number;
      /** Within this distance it is below 1.2 m (0: nowhere); always at least `noAccessRadiusMm`. */
      readonly crawlRadiusMm: number;
    }
);

function boundsOf(polygons: readonly (readonly Point[])[]): Bounds {
  const points = polygons.flat();
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}

/** The distance from an Eave face at which the Headroom reaches `heightMm`; 0 when it starts above it. */
function distanceFor(heightMm: number, kneeWallMm: number, pitchDegrees: number): number {
  if (kneeWallMm >= heightMm) return 0;
  return (heightMm - kneeWallMm) / Math.tan((pitchDegrees * Math.PI) / 180);
}

/**
 * The shading of a Level's attic, or null when there is nothing to shade: no roof, a gable roof
 * without Eave faces (its Warning says so), or no building yet.
 */
export function headroomShading(plan: Plan, levelId: string): HeadroomShading | null {
  const roof = plan.levels.find((l) => l.id === levelId)?.roof;
  if (roof === undefined) return null;
  // The building: the engine owns it (rooms and paired Wall bands), as the Attic area Warning needs it too.
  const footprint = buildingFootprint(plan, levelId);
  if (footprint.length === 0) return null;
  const bounds = boundsOf(footprint);
  // A flat pitch: the roof does not rise, so the knee wall height holds everywhere.
  if (roof.kind === "flat" || roof.pitchDegrees === 0) {
    return { footprint, bounds, kind: "uniform", band: headroomBand(roof.kneeWallMm) };
  }
  const eaves = eaveSegments(plan, levelId);
  if (eaves.length === 0) return null;
  return {
    footprint,
    bounds,
    kind: "eaves",
    eaves,
    noAccessRadiusMm: distanceFor(NO_ACCESS_BELOW_MM, roof.kneeWallMm, roof.pitchDegrees),
    crawlRadiusMm: distanceFor(CRAWL_BELOW_MM, roof.kneeWallMm, roof.pitchDegrees),
  };
}
