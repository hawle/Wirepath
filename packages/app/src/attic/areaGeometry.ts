import type { AtticArea } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";

/** Plain geometry of Attic areas for the tools and the drawing. Pure; positions are plan mm. */

export type AreaKind = AtticArea["kind"];

/** Which kind applies where areas overlap: keep-out over avoid over trunk. */
export const KIND_STRENGTH: Record<AreaKind, number> = { trunk: 0, avoid: 1, "keep-out": 2 };

/** The areas weakest first, so drawing them in this order leaves the strongest kind on top. */
export function strongestLast<T extends { kind: AreaKind }>(areas: readonly T[]): T[] {
  return areas
    .map((area, index) => ({ area, index }))
    .sort((a, b) => KIND_STRENGTH[a.area.kind] - KIND_STRENGTH[b.area.kind] || a.index - b.index)
    .map(({ area }) => area);
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function pointInPolygon(p: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** What is under a point: a corner or an edge (by index; edge `i` runs from corner `i` to `i + 1`), or the area. */
export type AreaHit =
  | { readonly part: "corner"; readonly areaId: string; readonly index: number }
  | { readonly part: "edge"; readonly areaId: string; readonly index: number }
  | { readonly part: "body"; readonly areaId: string };

/**
 * The part of an Attic area under `point`, within `radiusMm`: a corner first, then an edge, then the
 * inside. Where areas overlap, the strongest kind wins, then the one drawn last.
 */
export function hitArea(areas: readonly AtticArea[], point: Point, radiusMm: number): AreaHit | null {
  let corner: { d: number; hit: AreaHit } | null = null;
  let edge: { d: number; hit: AreaHit } | null = null;
  for (const area of areas) {
    area.polygon.forEach((p, i) => {
      const d = distance(point, p);
      if (d <= radiusMm && (corner === null || d < corner.d))
        corner = { d, hit: { part: "corner", areaId: area.id, index: i } };
      const e = distanceToSegment(point, p, area.polygon[(i + 1) % area.polygon.length]!);
      if (e <= radiusMm && (edge === null || e < edge.d))
        edge = { d: e, hit: { part: "edge", areaId: area.id, index: i } };
    });
  }
  if (corner !== null) return (corner as { hit: AreaHit }).hit;
  if (edge !== null) return (edge as { hit: AreaHit }).hit;
  const inside = strongestLast(areas)
    .filter((a) => pointInPolygon(point, a.polygon))
    .at(-1);
  return inside === undefined ? null : { part: "body", areaId: inside.id };
}

/** The polygon moved by (`dx`, `dy`). */
export const translated = (polygon: readonly Point[], dx: number, dy: number): Point[] =>
  polygon.map((p) => ({ x: p.x + dx, y: p.y + dy }));

/** The polygon with corner `index` at `to`. */
export const withCornerAt = (polygon: readonly Point[], index: number, to: Point): Point[] =>
  polygon.map((p, i) => (i === index ? to : p));

/** The unit normal of edge `index` (to its left, seen from corner `index` to the next one); null when it has no length. */
export function edgeNormal(polygon: readonly Point[], index: number): Point | null {
  const a = polygon[index]!;
  const b = polygon[(index + 1) % polygon.length]!;
  const length = distance(a, b);
  return length === 0 ? null : { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
}

/**
 * Edge `index` moved `offsetMm` along its normal: it stays parallel to itself, and the edges at its
 * ends follow (they change length and direction; the edge itself does not).
 */
export function withEdgeMoved(polygon: readonly Point[], index: number, offsetMm: number): Point[] {
  const n = edgeNormal(polygon, index);
  if (n === null) return [...polygon];
  const next = (index + 1) % polygon.length;
  return polygon.map((p, i) =>
    i === index || i === next
      ? { x: Math.round(p.x + n.x * offsetMm), y: Math.round(p.y + n.y * offsetMm) }
      : p,
  );
}

/** The polygon with a corner added on edge `index`, at the point of the edge nearest to `at`. */
export function withCornerAdded(polygon: readonly Point[], index: number, at: Point): Point[] {
  const a = polygon[index]!;
  const b = polygon[(index + 1) % polygon.length]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length2));
  const corner = { x: Math.round(a.x + dx * t), y: Math.round(a.y + dy * t) };
  return [...polygon.slice(0, index + 1), corner, ...polygon.slice(index + 1)];
}

/** The polygon without corner `index`. */
export const withoutCorner = (polygon: readonly Point[], index: number): Point[] =>
  polygon.filter((_, i) => i !== index);

/** The rectangle with opposite corners `a` and `b`, as a polygon (clockwise on screen). */
export const rectangle = (a: Point, b: Point): Point[] => [
  { x: a.x, y: a.y },
  { x: b.x, y: a.y },
  { x: b.x, y: b.y },
  { x: a.x, y: b.y },
];

/** The centre of mass of a polygon; the mean of its corners when it has no area. */
export function centroid(polygon: readonly Point[]): Point {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const cross = a.x * b.y - b.x * a.y;
    twice += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  });
  if (twice === 0) {
    const n = polygon.length;
    return { x: polygon.reduce((s, p) => s + p.x, 0) / n, y: polygon.reduce((s, p) => s + p.y, 0) / n };
  }
  return { x: cx / (3 * twice), y: cy / (3 * twice) };
}

export function areaM2(polygon: readonly Point[]): number {
  let twice = 0;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    twice += a.x * b.y - b.x * a.y;
  });
  return Math.abs(twice) / 2 / 1_000_000;
}
