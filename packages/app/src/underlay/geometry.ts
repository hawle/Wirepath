import { mmPerPixel, type Plan } from "@wirepath/engine";
import type { Bounds, Point } from "../view/matrix.ts";

type Underlay = Plan["underlays"][number];

/** Where an image lies on the plan: its top-left pixel at `offset` (plan mm), `mmPerPx` plan mm per image pixel. */
export interface Placement {
  readonly offset: Point;
  readonly mmPerPx: number;
}

export const placementOf = (underlay: Underlay): Placement => ({
  offset: underlay.offset,
  mmPerPx: mmPerPixel(underlay.calibration),
});

/** The plan point an image pixel is at. */
export const imageToPlan = (placement: Placement, px: Point): Point => ({
  x: placement.offset.x + px.x * placement.mmPerPx,
  y: placement.offset.y + px.y * placement.mmPerPx,
});

/** The image pixel (fractional) at a plan point. */
export const planToImage = (placement: Placement, point: Point): Point => ({
  x: (point.x - placement.offset.x) / placement.mmPerPx,
  y: (point.y - placement.offset.y) / placement.mmPerPx,
});

/** Calibration points are whole pixels. */
export const wholePixel = (px: Point): Point => ({ x: Math.round(px.x), y: Math.round(px.y) });

export const pixelDistance = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

/** An image shown before it has a Calibration is drawn this many mm wide, so it fits a house. */
const PROVISIONAL_WIDTH_MM = 10_000;

export const provisionalPlacement = (imageWidthPx: number): Placement => ({
  offset: { x: 0, y: 0 },
  mmPerPx: PROVISIONAL_WIDTH_MM / Math.max(1, imageWidthPx),
});

/** The plan rectangle an image of `width` × `height` pixels covers. */
export function imageBounds(placement: Placement, width: number, height: number): Bounds {
  const far = imageToPlan(placement, { x: width, y: height });
  return { minX: placement.offset.x, minY: placement.offset.y, maxX: far.x, maxY: far.y };
}

/** How far a measured length is off the real one, in percent of the real length. */
export const percentOff = (measuredMm: number, realMm: number): number =>
  (Math.abs(measuredMm - realMm) / realMm) * 100;

/**
 * Whether anything is traced on a Level: Wall faces, Room dividers, rooms, Attic areas or devices.
 * Recalibrating a Level that has content asks whether the plan scales with the image.
 */
export function levelHasContent(plan: Plan, levelId: string): boolean {
  const spaceIds = new Set(plan.spaces.filter((s) => s.levelId === levelId).map((s) => s.id));
  return (
    plan.wallFaces.some((f) => f.levelId === levelId) ||
    plan.roomDividers.some((d) => d.levelId === levelId) ||
    plan.spaces.some((s) => s.levelId === levelId && s.kind !== "outdoor") ||
    plan.atticAreas.some((a) => a.levelId === levelId) ||
    plan.devices.some((d) => spaceIds.has(d.spaceId))
  );
}

/** Which end of an edge a point is on: within `tolerance` of it, the nearer one; else null. */
export function endpointAt(edge: { a: Point; b: Point }, point: Point, tolerance: number): "a" | "b" | null {
  const toA = pixelDistance(edge.a, point);
  const toB = pixelDistance(edge.b, point);
  if (Math.min(toA, toB) > tolerance) return null;
  return toA <= toB ? "a" : "b";
}
