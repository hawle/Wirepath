/*
 * The geometry of a Wall pair as the wall-pair tool draws it: a face and its partner a thickness
 * away on one side, and the partner trimmed to meet the last pair's at a corner. Pure; the app's
 * tool and the sample builder both use it, so a drawn house and the sample pair the same way.
 */

interface Pt {
  x: number;
  y: number;
}
export interface FaceEnds {
  a: Pt;
  b: Pt;
}

/** A trimmed corner further than this from the face start is not a corner (an acute bend). */
const MAX_CORNER_REACH_MM = 3 * 700;

/**
 * The partner of a face: parallel to it, `offsetMm` away on `side` (1: the face's left, normal
 * (-uy, ux) with u from a to b; -1: its right). Ends are whole millimetres.
 */
export function partnerEnds(face: FaceEnds, side: 1 | -1, offsetMm: number): FaceEnds {
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  const n = { x: -(face.b.y - face.a.y) / length, y: (face.b.x - face.a.x) / length };
  const shift = (p: Pt): Pt => ({
    x: Math.round(p.x + n.x * side * offsetMm),
    y: Math.round(p.y + n.y * side * offsetMm),
  });
  return { a: shift(face.a), b: shift(face.b) };
}

/** Where the lines of two faces meet, on whole millimetres; null when they are (nearly) parallel. */
export function cornerOf(first: FaceEnds, next: FaceEnds): Pt | null {
  const d1 = { x: first.b.x - first.a.x, y: first.b.y - first.a.y };
  const d2 = { x: next.b.x - next.a.x, y: next.b.y - next.a.y };
  const denominator = d1.x * d2.y - d1.y * d2.x;
  const lengths = Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y);
  if (lengths === 0 || Math.abs(denominator) / lengths < 0.035) return null;
  const t = ((next.a.x - first.a.x) * d2.y - (next.a.y - first.a.y) * d2.x) / denominator;
  return { x: Math.round(first.a.x + d1.x * t), y: Math.round(first.a.y + d1.y * t) };
}

const same = (p: Pt, q: Pt) => p.x === q.x && p.y === q.y;
const lengthOf = (s: FaceEnds) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
/** How far along the segment, from a toward b, a point on its line is. */
const alongFrom = (s: FaceEnds, p: Pt) =>
  ((p.x - s.a.x) * (s.b.x - s.a.x) + (p.y - s.a.y) * (s.b.y - s.a.y)) / lengthOf(s);

/**
 * When a pair continues a chain, its partner is trimmed to meet the last pair's partner at their
 * corner, and the last partner is shortened to the same corner. `last` is the last pair's partner
 * as drawn and its side; `stored` is that partner face as the Plan holds it now (it must still be
 * the drawn one); `from` is where the new face starts; `next` is the new partner and its side.
 * Returns the new partner's trimmed ends and the last partner's shortened ones, or null when the
 * two do not meet at a corner (other side, parallel, too far, or the corner is off either end).
 */
export function trimToLast(
  last: { partner: FaceEnds; side: 1 | -1 },
  stored: FaceEnds | undefined,
  from: Pt,
  next: { partner: FaceEnds; side: 1 | -1 },
): { ends: FaceEnds; shortened: FaceEnds } | null {
  const corner = cornerOf(last.partner, next.partner);
  if (
    stored === undefined ||
    corner === null ||
    last.side !== next.side ||
    !same(stored.a, last.partner.a) ||
    !same(stored.b, last.partner.b) ||
    Math.hypot(corner.x - from.x, corner.y - from.y) > MAX_CORNER_REACH_MM ||
    alongFrom(last.partner, corner) <= 0 ||
    alongFrom(next.partner, corner) >= lengthOf(next.partner)
  ) {
    return null;
  }
  return {
    ends: { a: corner, b: next.partner.b },
    shortened: { a: stored.a, b: corner },
  };
}
