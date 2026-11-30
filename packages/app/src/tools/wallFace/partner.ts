import type { Point } from "../../view/matrix.ts";

/**
 * The partner of a Wall face in wall-pair mode: a face parallel to it on one side. Pure; the
 * tool turns the pointer, the typed thickness and the Underlay's wall edge into one of these.
 */

/** The thickness presets of the tool options bar, in cm. */
export const PRESETS_CM = [10, 12, 20, 25, 30, 38, 50] as const;

/** A partner is a Wall only 5 to 70 cm from its face (the engine's pairing range). */
export const MIN_THICKNESS_MM = 50;
export const MAX_THICKNESS_MM = 700;

/** How near, in pixels, the cursor must be to the image edge, or to a preset, to snap to it. */
export const IMAGE_EDGE_RADIUS_PX = 10;
export const PRESET_RADIUS_PX = 6;

export type PartnerKind = "image" | "preset" | "typed" | "free";

export interface Partner {
  /** 1: the face's left (normal (-uy, ux), u from a to b); -1: its right. */
  readonly side: 1 | -1;
  readonly offsetMm: number;
  readonly kind: PartnerKind;
  readonly a: Point;
  readonly b: Point;
}

export interface PartnerOptions {
  /** Pixels per mm, to turn the snap radii into plan mm. */
  readonly scale: number;
  /** Alt is held: no snapping. */
  readonly alt: boolean;
  /** The typed thickness in mm, if one is typed and readable. */
  readonly typedMm: number | null;
  /** The wall's far edge in the image on each side of the face, in mm from it; null when none. */
  readonly edges: { readonly 1: number | null; readonly [-1]: number | null };
}

/**
 * The partner for a cursor position, or null when it would be less than 5 or more than 70 cm
 * from the face. The side is the cursor's. The distance is the typed thickness; else the
 * image's wall edge within 10 px of the cursor; else the nearest preset within 6 px; else the
 * cursor's own distance. Ends are whole millimetres.
 */
export function partnerFor(
  face: { a: Point; b: Point },
  cursor: Point,
  { scale, alt, typedMm, edges }: PartnerOptions,
): Partner | null {
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  if (length === 0) return null;
  const n = { x: -(face.b.y - face.a.y) / length, y: (face.b.x - face.a.x) / length };
  const signed = (cursor.x - face.a.x) * n.x + (cursor.y - face.a.y) * n.y;
  const side: 1 | -1 = signed < 0 ? -1 : 1;
  const away = Math.abs(signed);

  let offsetMm = away;
  let kind: PartnerKind = "free";
  if (typedMm !== null) {
    offsetMm = typedMm;
    kind = "typed";
  } else if (!alt) {
    const edge = edges[side];
    const preset = nearest(
      PRESETS_CM.map((cm) => cm * 10),
      away,
    );
    if (edge !== null && Math.abs(edge - away) <= IMAGE_EDGE_RADIUS_PX / scale) {
      offsetMm = edge;
      kind = "image";
    } else if (Math.abs(preset - away) <= PRESET_RADIUS_PX / scale) {
      offsetMm = preset;
      kind = "preset";
    }
  }
  offsetMm = Math.round(offsetMm);
  if (offsetMm < MIN_THICKNESS_MM || offsetMm > MAX_THICKNESS_MM) return null;

  const shift = (p: Point): Point => ({
    x: Math.round(p.x + n.x * side * offsetMm),
    y: Math.round(p.y + n.y * side * offsetMm),
  });
  return { side, offsetMm, kind, a: shift(face.a), b: shift(face.b) };
}

function nearest(values: readonly number[], target: number): number {
  return values.reduce((best, v) => (Math.abs(v - target) < Math.abs(best - target) ? v : best));
}

/**
 * Where the lines of two faces meet, on whole millimetres; null when they are parallel. The
 * tool uses it to trim the partners of two chained pairs to a shared corner.
 */
export function cornerOf(first: { a: Point; b: Point }, next: { a: Point; b: Point }): Point | null {
  const d1 = { x: first.b.x - first.a.x, y: first.b.y - first.a.y };
  const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
  const denominator = d1.x * d2.y - d1.y * d2.x;
  const lengths = Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y);
  if (lengths === 0 || Math.abs(denominator) / lengths < 0.035) return null;
  const t = ((next.a.x - first.a.x) * d2.y - (next.a.y - first.a.y) * d2.x) / denominator;
  return { x: Math.round(first.a.x + d1.x * t), y: Math.round(first.a.y + d1.y * t) };
}
