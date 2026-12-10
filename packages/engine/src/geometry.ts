/** Plain polygon geometry in plan mm, for the attic: validity, area and "is it inside". Pure. */

type Point = { x: number; y: number };

type Point3 = { x: number; y: number; z: number };

/** A 3D point as a map key: "x,y,z". */
export const pointKey = (p: Point3): string => `${p.x},${p.y},${p.z}`;

/** The straight distance between two 3D points, in mm. */
export const distance3 = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** A polygon is a ring of corners; the last corner joins back to the first. */
export type Ring = readonly Point[];

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const dot = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.x - o.x) + (a.y - o.y) * (b.y - o.y);
const edges = (ring: Ring): [Point, Point][] => ring.map((p, i) => [p, ring[(i + 1) % ring.length]!]);

/** The area of a ring in mm2, whichever way it is wound. */
export function ringAreaMm2(ring: Ring): number {
  let twice = 0;
  for (const [a, b] of edges(ring)) twice += a.x * b.y - b.x * a.y;
  return Math.abs(twice) / 2;
}

const onSegment = (p: Point, a: Point, b: Point) =>
  cross(a, b, p) === 0 &&
  Math.min(a.x, b.x) <= p.x &&
  p.x <= Math.max(a.x, b.x) &&
  Math.min(a.y, b.y) <= p.y &&
  p.y <= Math.max(a.y, b.y);

/** Do two segments share any point (touching counts)? Exact: corners are whole mm. */
function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = Math.sign(cross(a, b, c));
  const d2 = Math.sign(cross(a, b, d));
  const d3 = Math.sign(cross(c, d, a));
  const d4 = Math.sign(cross(c, d, b));
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
}

/**
 * Why a ring cannot be a drawn shape, or null when it can: a corner repeated one after another,
 * an edge that folds back over the one before it, or two edges that cross or touch.
 */
export function ringProblem(ring: Ring): string | null {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    if (a.x === b.x && a.y === b.y) return "two corners in a row are at the same point";
  }
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    const c = ring[(i + 2) % n]!;
    if (cross(a, b, c) === 0 && dot(b, a, c) > 0) return "the polygon intersects itself";
  }
  const all = edges(ring);
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours through the closing edge
      if (segmentsMeet(all[i]![0], all[i]![1], all[j]![0], all[j]![1]))
        return "the polygon intersects itself";
    }
  }
  return null;
}

export function pointInRing(p: Point, ring: Ring): boolean {
  let inside = false;
  for (const [a, b] of edges(ring)) {
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Distance from `p` to the segment `a`-`b`, in plan mm. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** A point this close to the border of a ring (mm) counts as on it. */
const TOLERANCE_MM = 2;
/** How far to step off an edge to see which side of it is covered. */
const PROBE_MM = 10;

const covered = (p: Point, rings: readonly Ring[]) =>
  rings.some(
    (ring) =>
      pointInRing(p, ring) || edges(ring).some(([a, b]) => distanceToSegment(p, a, b) <= TOLERANCE_MM),
  );

/** Where along the segment `a`-`b` (0 to 1) other segments cross it or end on it, with 0 and 1. */
function cuts(a: Point, b: Point, others: readonly [Point, Point][]): number[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const ts = [0, 1];
  for (const [c, d] of others) {
    const rc = cross(a, b, c);
    const rd = cross(a, b, d);
    if (rc * rd < 0) {
      const t = rc / (rc - rd); // c and d are on either side of the line: where c-d meets it
      const x = c.x + (d.x - c.x) * t;
      const y = c.y + (d.y - c.y) * t;
      ts.push(((x - a.x) * dx + (y - a.y) * dy) / length2);
    }
    for (const q of [c, d]) {
      if (distanceToSegment(q, a, b) <= TOLERANCE_MM)
        ts.push(((q.x - a.x) * dx + (q.y - a.y) * dy) / length2);
    }
  }
  return ts.filter((t) => t >= 0 && t <= 1).sort((p, q) => p - q);
}

/** The midpoints of the pieces a segment is cut into. */
function pieceMidpoints(a: Point, b: Point, others: readonly [Point, Point][]): Point[] {
  const ts = cuts(a, b, others);
  const mids: Point[] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    const t = (ts[i]! + ts[i + 1]!) / 2;
    if (ts[i + 1]! - ts[i]! > 1e-9) mids.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return mids;
}

/**
 * Does `ring` lie wholly inside the union of `rings`? Edges within 2 mm of a border count as on
 * it. It does when every piece of its border is covered, and no border of the union runs through
 * it with uncovered ground on the other side (a gap between two rooms, a courtyard).
 */
export function ringWithin(ring: Ring, rings: readonly Ring[]): boolean {
  const unionEdges = rings.flatMap(edges);
  for (const [a, b] of edges(ring)) {
    if (pieceMidpoints(a, b, unionEdges).some((m) => !covered(m, rings))) return false;
  }
  const everyEdge = [...unionEdges, ...edges(ring)];
  for (const [a, b] of unionEdges) {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) continue;
    const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
    for (const m of pieceMidpoints(a, b, everyEdge)) {
      for (const side of [1, -1]) {
        const probe = { x: m.x + normal.x * PROBE_MM * side, y: m.y + normal.y * PROBE_MM * side };
        if (pointInRing(probe, ring) && !covered(probe, rings)) return false;
      }
    }
  }
  return true;
}
