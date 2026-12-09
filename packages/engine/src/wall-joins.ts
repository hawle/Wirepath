import { compareIds } from "./ids.ts";
import { MAX_WALL_THICKNESS_MM } from "./pairing.ts";
import { JOIN_TOLERANCE_MM } from "./rooms.ts";
import type { Plan } from "./schema.ts";
import { cornerOf, type FaceEnds } from "./wall-pair.ts";

/*
 * Closing the joint where a Wall's end meets another Wall (#249), so Walls drawn as separate
 * strokes close like the corners of one stroke do. At a point where a Wall of two faces ends:
 *
 * - L-corner: the other Wall ends there too, inside the band of this one or just short of it.
 *   Both Walls' faces end at the corner points: the two inner faces (each on the other Wall's
 *   side) at the inner corner, the two outer faces at the outer corner.
 * - T-junction: the other Wall runs on past this one's far face, or its end is closed already
 *   (both its faces end on a third Wall: a corner or a junction there). This Wall's faces end on
 *   the other Wall's near face; the other Wall stays as it is.
 * - Thickness step: the other Wall is parallel and carries on where this one ends, its end open.
 *   This Wall's ends line up with the other's, and a short face closes each side where the faces
 *   do not continue each other.
 *
 * Pure: the `joinWalls` edit applies it. Faces keep their IDs; only the ends at the joint move.
 */

type Pt = { x: number; y: number };
type WallFace = Plan["wallFaces"][number];
type Wall = Plan["walls"][number];
type End = "a" | "b";

/** What closing a joint changes: new places for face ends, and faces to add across steps. */
export interface WallJoin {
  /** The new place of a face end, by `faceId:a` or `faceId:b`. */
  readonly ends: ReadonlyMap<string, Pt>;
  /** Faces to add, each across a thickness step. */
  readonly steps: readonly FaceEnds[];
}

/** How far the band of a Wall still reaches past its ends for a joint: the thickest Wall. */
const REACH_MM = MAX_WALL_THICKNESS_MM;
/** A corner further than this from the joint is not a corner (an acute bend), as in the tool. */
const MAX_CORNER_REACH_MM = 3 * MAX_WALL_THICKNESS_MM;
/** Faces count as parallel up to about 2° apart, as in pairing. */
const PARALLEL = 0.035;
/** A face moved at a joint must keep at least this length. */
const MIN_FACE_MM = 10;

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (v: Pt): Pt => {
  const length = Math.hypot(v.x, v.y);
  return { x: v.x / length, y: v.y / length };
};
const endKey = (faceId: string, end: End) => `${faceId}:${end}`;
const other = (end: End): End => (end === "a" ? "b" : "a");

/** A Wall of two faces in its own frame: `s` along its first face, `c` across it. */
interface Geo {
  readonly wall: Wall;
  readonly faces: readonly [WallFace, WallFace];
  readonly u: Pt;
  readonly n: Pt;
  readonly origin: Pt;
  /** Its extent along `u`, over both faces. */
  readonly s0: number;
  readonly s1: number;
  /** Its band across `n`. */
  readonly c0: number;
  readonly c1: number;
}

function geoOf(wall: Wall, faceById: ReadonlyMap<string, WallFace>): Geo | null {
  if (wall.faceIds.length !== 2) return null;
  const f = faceById.get(wall.faceIds[0]!);
  const g = faceById.get(wall.faceIds[1]!);
  if (f === undefined || g === undefined || dist(f.a, f.b) === 0) return null;
  const u = unit(sub(f.b, f.a));
  const n = { x: -u.y, y: u.x };
  const origin = f.a;
  const ss = [f.a, f.b, g.a, g.b].map((p) => dot(sub(p, origin), u));
  const cs = [0, dot(sub(g.a, origin), n), dot(sub(g.b, origin), n)];
  return {
    wall,
    faces: [f, g],
    u,
    n,
    origin,
    s0: Math.min(...ss),
    s1: Math.max(...ss),
    c0: Math.min(...cs),
    c1: Math.max(...cs),
  };
}

const sOf = (w: Geo, p: Pt) => dot(sub(p, w.origin), w.u);
const cOf = (w: Geo, p: Pt) => dot(sub(p, w.origin), w.n);

/** The end of a face that lies further toward `toward`. */
const endToward = (face: WallFace, toward: Pt): End =>
  dot(face.a, toward) >= dot(face.b, toward) ? "a" : "b";

/**
 * Whether `w`, run on by `REACH_MM` past both ends, reaches the joint at `p` of Wall `a`: its band
 * holds `p`, or, for a Wall parallel to `a`, the two bands overlap across it (a thickness step,
 * where `p` may lie on the thicker Wall's part). How far `p` is off its extent, else null.
 */
function reachOf(w: Geo, a: Geo, p: Pt): number | null {
  const s = sOf(w, p);
  if (s < w.s0 - REACH_MM || s > w.s1 + REACH_MM) return null;
  const across = (lo: number, hi: number) => {
    const c = cOf(w, p);
    return c >= lo - JOIN_TOLERANCE_MM && c <= hi + JOIN_TOLERANCE_MM;
  };
  if (!across(w.c0, w.c1)) {
    if (Math.abs(cross(a.u, w.u)) >= PARALLEL) return null;
    const cs = a.faces.flatMap((f) => [cOf(w, f.a), cOf(w, f.b)]);
    if (Math.min(w.c1, Math.max(...cs)) - Math.max(w.c0, Math.min(...cs)) <= JOIN_TOLERANCE_MM) return null;
  }
  return Math.max(0, w.s0 - s, s - w.s1);
}

/** Where a face's line crosses the line through `p` along `d`; null when (nearly) parallel. */
function crossing(face: FaceEnds, p: Pt, d: Pt): Pt | null {
  return cornerOf(face, { a: p, b: { x: p.x + d.x * 1000, y: p.y + d.y * 1000 } });
}

/** Whether `p` lies on `face`, its ends included. */
function onFace(face: FaceEnds, p: Pt): boolean {
  const length = dist(face.a, face.b);
  if (length === 0) return dist(face.a, p) <= JOIN_TOLERANCE_MM;
  const u = unit(sub(face.b, face.a));
  const t = dot(sub(p, face.a), u);
  return (
    t >= -JOIN_TOLERANCE_MM &&
    t <= length + JOIN_TOLERANCE_MM &&
    Math.abs(cross(u, sub(p, face.a))) <= JOIN_TOLERANCE_MM
  );
}

/** Whether moving `face`'s `end` to `to` keeps it a face running the same way, long enough. */
function keepsFace(face: WallFace, end: End, to: Pt): boolean {
  const fixed = face[other(end)];
  return dist(fixed, to) >= MIN_FACE_MM && dot(sub(to, fixed), sub(face[end], fixed)) > 0;
}

/**
 * The joint between `a`, a Wall with a face end at `at`, and `b`, another Wall that holds `at`;
 * `faces` are all the Level's faces. Adds what to change to `ends` and `steps`; false when it is
 * no joint the rules close.
 */
function joinPair(
  a: Geo,
  b: Geo,
  at: Pt,
  faces: readonly WallFace[],
  ends: Map<string, Pt>,
  steps: FaceEnds[],
): boolean {
  // Along `b`, toward the joint: the end of `b` nearer to `at`.
  const sAt = sOf(b, at);
  const toward = sAt - b.s0 <= b.s1 - sAt ? { x: -b.u.x, y: -b.u.y } : b.u;
  const tNear = Math.max(...b.faces.flatMap((f) => [dot(f.a, toward), dot(f.b, toward)]));
  // The end of `b` is closed already: both its faces end on a third Wall (a corner or a junction
  // there), so `b` stays as it is. A third Wall touching one corner only leaves the end open.
  const bTaken = b.faces.every((bf) => {
    const end = bf[endToward(bf, toward)];
    return faces.some((g) => !a.faces.includes(g) && !b.faces.includes(g) && onFace(g, end));
  });
  // Into the body of `a`, away from the joint.
  const aFace = a.faces.find((f) => dist(f.a, at) <= JOIN_TOLERANCE_MM || dist(f.b, at) <= JOIN_TOLERANCE_MM);
  if (aFace === undefined) return false;
  const aEnd: End = dist(aFace.a, at) <= dist(aFace.b, at) ? "a" : "b";
  const intoA = unit(sub(aFace[other(aEnd)], aFace[aEnd]));
  const intoB = { x: -toward.x, y: -toward.y };
  /** The end of a face of `a` at the joint: away from the body of `a`. */
  const aNear = (f: WallFace) => endToward(f, { x: -intoA.x, y: -intoA.y });

  const changes = new Map<string, Pt>();
  const move = (face: WallFace, end: End, to: Pt): boolean => {
    if (!keepsFace(face, end, to)) return false;
    if (to.x !== face[end].x || to.y !== face[end].y) changes.set(endKey(face.id, end), to);
    return true;
  };

  if (Math.abs(cross(a.u, b.u)) < PARALLEL) {
    // A thickness step: `a` carries on from the end of `b` (a little short of it or into it),
    // not alongside it.
    if (bTaken || dot(intoA, intoB) >= 0) return false;
    if (Math.abs(dot(at, toward) - tNear) > REACH_MM) return false;
    // Pair the faces side by side across `b`, and line the ends of `a` up with those of `b`.
    const [a0, a1] = [...a.faces].sort((f, g) => cOf(b, f.a) - cOf(b, g.a));
    const [b0, b1] = [...b.faces].sort((f, g) => cOf(b, f.a) - cOf(b, g.a));
    for (const [af, bf] of [
      [a0!, b0!],
      [a1!, b1!],
    ] as const) {
      const bEnd = endToward(bf, toward);
      const bPoint = bf[bEnd];
      const target = crossing(af, bPoint, b.n);
      if (target === null || !move(af, aNear(af), target)) return false;
      if (Math.abs(cOf(b, af.a) - cOf(b, bf.a)) > JOIN_TOLERANCE_MM) steps.push({ a: target, b: bPoint });
    }
    for (const [k, p] of changes) ends.set(k, p);
    return true;
  }

  // Where the faces of `a` cross the line of `b`, toward the joint.
  const tA = a.faces
    .map((f) => crossing(f, b.origin, b.u))
    .filter((p) => p !== null)
    .map((p) => dot(p, toward));
  if (tA.length !== 2) return false;
  const tFar = Math.max(...tA);
  const tClose = Math.min(...tA);
  if (tNear < tClose - REACH_MM) return false;

  // Each Wall's face on the other Wall's side.
  const sideOf = (w: Geo, f: WallFace, d: Pt) => dot(sub(f.a, w.faces[0].a), w.n) * dot(w.n, d);
  const [bInner, bOuter] =
    sideOf(b, b.faces[1], intoA) > 0 ? [b.faces[1], b.faces[0]] : [b.faces[0], b.faces[1]];
  const [aInner, aOuter] =
    sideOf(a, a.faces[1], intoB) > 0 ? [a.faces[1], a.faces[0]] : [a.faces[0], a.faces[1]];

  if (bTaken || tNear > tFar + JOIN_TOLERANCE_MM) {
    // A T-junction: `b` runs on past `a`, or is closed already; the faces of `a` end on the face
    // of `b` they meet.
    for (const f of a.faces) {
      const to = cornerOf(f, bInner);
      if (to === null || dist(to, at) > MAX_CORNER_REACH_MM || !move(f, aNear(f), to)) return false;
    }
    for (const [k, p] of changes) ends.set(k, p);
    return true;
  }

  // An L-corner: inner faces meet at the inner corner, outer faces at the outer corner.
  const inner = cornerOf(aInner, bInner);
  const outer = cornerOf(aOuter, bOuter);
  if (inner === null || outer === null) return false;
  if (dist(inner, at) > MAX_CORNER_REACH_MM || dist(outer, at) > MAX_CORNER_REACH_MM) return false;
  const bNear = (f: WallFace) => endToward(f, toward);
  if (
    !move(aInner, aNear(aInner), inner) ||
    !move(aOuter, aNear(aOuter), outer) ||
    !move(bInner, bNear(bInner), inner) ||
    !move(bOuter, bNear(bOuter), outer)
  ) {
    return false;
  }
  for (const [k, p] of changes) ends.set(k, p);
  return true;
}

/**
 * What closes the joint at `at` on a Level: for each Wall of two faces that ends there (by ID: a
 * face end at the point, the other face's end near it along the Wall), the nearest other Wall
 * whose band, run on past its ends, holds the point. Empty when nothing is to close (no Wall ends
 * there, no other Wall is near, or the faces would turn round).
 */
export function wallJoinAt(plan: Plan, levelId: string, at: Pt): WallJoin {
  const faces = plan.wallFaces.filter((f) => f.levelId === levelId);
  const faceById = new Map(faces.map((f) => [f.id, f]));
  const geos = plan.walls
    .filter((w) => w.faceIds.every((id) => faceById.has(id)))
    .map((w) => geoOf(w, faceById))
    .filter((g) => g !== null)
    .sort((g, h) => compareIds(g.wall.id, h.wall.id));
  const ends = new Map<string, Pt>();
  const steps: FaceEnds[] = [];
  // Pairing makes a Wall of any parallel faces that overlap: one may end at the point and the
  // other metres short of it, along the stretch they share. Such a Wall does not end here.
  const endsAt = (g: Geo) =>
    g.faces.some((f) => dist(f.a, at) <= JOIN_TOLERANCE_MM || dist(f.b, at) <= JOIN_TOLERANCE_MM) &&
    g.faces.every(
      (f) => Math.min(Math.abs(sOf(g, f.a) - sOf(g, at)), Math.abs(sOf(g, f.b) - sOf(g, at))) <= REACH_MM,
    );
  /** The Walls joined so far: a joint between two Walls is closed once, from either side. */
  const joined = new Set<Geo>();
  for (const a of geos.filter(endsAt)) {
    if (joined.has(a)) continue;
    const candidates = geos
      .filter((b) => b !== a && !joined.has(b) && !b.faces.some((f) => a.faces.includes(f)))
      .map((b) => ({ b, off: reachOf(b, a, at) }))
      .filter((x): x is { b: Geo; off: number } => x.off !== null)
      .sort((x, y) => x.off - y.off || compareIds(x.b.wall.id, y.b.wall.id));
    for (const { b } of candidates) {
      if (!joinPair(a, b, at, faces, ends, steps)) continue;
      joined.add(a).add(b);
      break;
    }
  }
  return { ends, steps };
}
