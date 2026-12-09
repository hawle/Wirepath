import type { Plan } from "@wirepath/engine";
import type { Bounds, Point } from "../view/matrix.ts";

/** Plan geometry helpers for drawing. Pure; positions are plan millimetres. */

type Wall = Plan["walls"][number];
type WallFace = Plan["wallFaces"][number];
export type Region = { outline: Point[]; holes: Point[][] };

function ringArea(ring: readonly Point[]): number {
  let sum = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    sum += p.x * q.y - q.x * p.y;
  });
  return Math.abs(sum) / 2;
}

/** The area of a room in m²: its outline minus the rooms cut out of it. */
export function regionAreaM2(region: Region): number {
  const mm2 = ringArea(region.outline) - region.holes.reduce((sum, hole) => sum + ringArea(hole), 0);
  return mm2 / 1_000_000;
}

function centroid(ring: readonly Point[]): Point {
  let area = 0;
  let x = 0;
  let y = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    const cross = p.x * q.y - q.x * p.y;
    area += cross;
    x += (p.x + q.x) * cross;
    y += (p.y + q.y) * cross;
  });
  return area === 0 ? ring[0]! : { x: x / (3 * area), y: y / (3 * area) };
}

/** Whether `p` is inside the region. Even-odd: the outline and the holes together decide. */
export function insideRegion(region: Region, p: Point): boolean {
  let inside = false;
  for (const ring of [region.outline, ...region.holes]) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!;
      const b = ring[j]!;
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

/** The inside stretches of the region along the horizontal line at `y`, as x ranges left to right. */
export function spansAt(region: Region, y: number): [number, number][] {
  const crossings: number[] = [];
  for (const ring of [region.outline, ...region.holes]) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!;
      const b = ring[j]!;
      if (a.y > y !== b.y > y) crossings.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
    }
  }
  crossings.sort((m, n) => m - n);
  const spans: [number, number][] = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) spans.push([crossings[i]!, crossings[i + 1]!]);
  return spans;
}

/** The inside stretches of the region along the vertical line at `x`, as y ranges top to bottom. */
export function spansAtX(region: Region, x: number): [number, number][] {
  const flip = (ring: readonly Point[]) => ring.map((p) => ({ x: p.y, y: p.x }));
  return spansAt({ outline: flip(region.outline), holes: region.holes.map(flip) }, x);
}

/** An SVG path of a region's outline and holes, to fill with the even-odd rule. */
export function regionPath(region: Region): string {
  return [region.outline, ...region.holes]
    .map((ring) => `M${ring.map((p) => `${p.x} ${p.y}`).join("L")}Z`)
    .join("");
}

/**
 * Where a room's name and area go: the outline's centroid, or when that falls outside the room
 * (an L shape, a hole), the middle of the longest stretch of room found along a few horizontal lines.
 */
export function labelPoint(region: Region): Point {
  const c = centroid(region.outline);
  if (insideRegion(region, c)) return c;
  const ys = region.outline.map((p) => p.y);
  const top = Math.min(...ys);
  const height = Math.max(...ys) - top;
  let best: { length: number; point: Point } | null = null;
  for (const y of [c.y, ...Array.from({ length: 9 }, (_, i) => top + (height * (i + 1)) / 10)]) {
    for (const [from, to] of spansAt(region, y)) {
      if (best === null || to - from > best.length)
        best = { length: to - from, point: { x: (from + to) / 2, y } };
    }
  }
  return best?.point ?? c;
}

/**
 * The band of a Wall of two faces: the quadrilateral between them over their spans. A Wall of one
 * face has an unknown thickness, so it has no band.
 */
export function wallBandPolygon(wall: Wall, faces: ReadonlyMap<string, WallFace>): Point[] | null {
  if (wall.faceIds.length !== 2) return null;
  const [first, second] = wall.faceIds.map((id) => faces.get(id));
  const [span1, span2] = wall.spans;
  if (first === undefined || second === undefined || span2 === undefined) return null;
  const along = (face: WallFace, mm: number): Point => {
    const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
    return {
      x: face.a.x + ((face.b.x - face.a.x) * mm) / length,
      y: face.a.y + ((face.b.y - face.a.y) * mm) / length,
    };
  };
  const p0 = along(first, span1.fromMm);
  const p1 = along(first, span1.toMm);
  const q0 = along(second, span2.fromMm);
  const q1 = along(second, span2.toMm);
  const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  // The second face may run the other way; join the nearer ends so the band is not twisted.
  const straight = d(p0, q0) + d(p1, q1) <= d(p0, q1) + d(p1, q0);
  return straight ? [p0, p1, q1, q0] : [p0, p1, q0, q1];
}

/** The box around everything drawn on a Level, or null when nothing is. */
export function levelBounds(plan: Plan, levelId: string): Bounds | null {
  const points: Point[] = [
    ...plan.wallFaces.filter((f) => f.levelId === levelId).flatMap((f) => [f.a, f.b]),
    ...plan.roomDividers.filter((d) => d.levelId === levelId).flatMap((d) => d.polyline),
    ...plan.spaces.flatMap((s) => (s.levelId === levelId && s.kind !== "outdoor" ? s.polygon.outline : [])),
  ];
  if (points.length === 0) return null;
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}
