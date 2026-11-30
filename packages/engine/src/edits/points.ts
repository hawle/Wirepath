import { assignDeviceSpaces } from "../devices.ts";
import { clampOpenings } from "../openings.ts";
import { pairWalls } from "../pairing.ts";
import { retraceRooms } from "../rooms.ts";
import { Point, type Plan } from "../schema.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";
import { isDividerEnd } from "./room-dividers.ts";

type Pt = { x: number; y: number };

const same = (p: Pt, q: Pt) => p.x === q.x && p.y === q.y;

/** `next` when any item changed, else `old` itself, so unchanged collections stay shared. */
const keep = <T>(next: T[], old: T[]): T[] => (next.every((x, i) => x === old[i]) ? old : next);

/** Where a point of the Level goes, or null when it stays. */
export type PointMove = (p: Pt) => Pt | null;

/**
 * Move points of one Level: every stored point there that `moveOf` moves (Wall face ends, Room
 * divider corners, room corners) goes to its new place, the Walls are paired again around the
 * faces that changed, and the Level's rooms re-trace their loops (a room whose loop no longer
 * closes keeps its outline, with the moved corners, and raises "Room not enclosed"). Openings and
 * wall devices stay where they were along their face (from the end that stays when only one end
 * moves), held inside the face when it gets shorter. The geometry edits (move point, move face)
 * are built on this; it refuses only a face left with both ends on one point. Returns the Plan,
 * sharing every object that did not move (the Plan itself when nothing did). `retrace: false`
 * leaves the rooms as moved (a drag preview), and the devices keep their Space (it is derived from
 * the re-traced rooms, so only the committed edit does it).
 */
export function moveLevelPoints(
  plan: Plan,
  levelId: string,
  moveOf: PointMove,
  { retrace = true }: { retrace?: boolean } = {},
): Plan {
  const moved = (p: Pt): Pt => {
    const q = moveOf(p);
    return q === null || same(p, q) ? p : { x: q.x, y: q.y };
  };
  const ring = (points: Pt[]): Pt[] => {
    const next = points.map(moved);
    return next.every((q, i) => q === points[i]) ? points : next;
  };

  const changed: string[] = [];
  /** The changed faces: how far what is on them moves along (from `a`) and their new length. */
  const along = new Map<string, { shift: number; length: number }>();
  const wallFaces = keep(
    plan.wallFaces.map((f) => {
      if (f.levelId !== levelId) return f;
      const a = moved(f.a);
      const b = moved(f.b);
      if (a === f.a && b === f.b) return f;
      if (same(a, b)) throw new EditError(`Wall face ${f.id} needs two different ends`);
      changed.push(f.id);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      // Only `a` moved: what is on the face keeps its distance from `b`.
      const shift = a !== f.a && b === f.b ? length - Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) : 0;
      along.set(f.id, { shift, length });
      return { ...f, a, b };
    }),
    plan.wallFaces,
  );
  const roomDividers = keep(
    plan.roomDividers.map((d) => {
      if (d.levelId !== levelId) return d;
      const polyline = ring(d.polyline);
      return polyline === d.polyline ? d : { ...d, polyline };
    }),
    plan.roomDividers,
  );
  const spaces = keep(
    plan.spaces.map((s) => {
      if (s.levelId !== levelId || s.kind === "outdoor") return s;
      const outline = ring(s.polygon.outline);
      const holes = s.polygon.holes.map(ring);
      if (outline === s.polygon.outline && holes.every((h, i) => h === s.polygon.holes[i])) return s;
      return { ...s, polygon: { outline, holes } };
    }),
    plan.spaces,
  );

  if (wallFaces === plan.wallFaces && roomDividers === plan.roomDividers && spaces === plan.spaces)
    return plan;
  /** Where something at `offsetMm` on a changed face goes: the same place, not before `a`. */
  const offset = (faceId: string, offsetMm: number): number => {
    const face = along.get(faceId);
    return face === undefined ? offsetMm : Math.max(0, Math.round(offsetMm + face.shift));
  };
  const openings = keep(
    plan.openings.map((o) => {
      const offsetMm = offset(o.wallFaceId, o.offsetMm);
      return offsetMm === o.offsetMm ? o : { ...o, offsetMm };
    }),
    plan.openings,
  );
  const devices = keep(
    plan.devices.map((d) => {
      if (d.mount === "ceiling") return d;
      const length = along.get(d.wallFaceId)?.length;
      const offsetMm = Math.min(
        offset(d.wallFaceId, d.offsetMm),
        length === undefined ? Infinity : Math.floor(length),
      );
      return offsetMm === d.offsetMm ? d : { ...d, offsetMm };
    }),
    plan.devices,
  );
  // A shortened face pulls its Openings back onto it.
  const next = clampOpenings({ ...plan, wallFaces, roomDividers, spaces, openings, devices }, changed);
  const paired = pairWalls(plan, next, changed);
  return retrace ? assignDeviceSpaces(retraceRooms(paired, [levelId])) : paired;
}

const key = (p: Pt) => `${p.x},${p.y}`;

/** Every stored point of a Level: Wall face ends, Room divider corners, room corners. */
function levelPoints(plan: Plan, levelId: string): Pt[] {
  return [
    ...plan.wallFaces.filter((f) => f.levelId === levelId).flatMap((f) => [f.a, f.b]),
    ...plan.roomDividers.filter((d) => d.levelId === levelId).flatMap((d) => d.polyline),
    ...plan.spaces.flatMap((s) =>
      s.levelId === levelId && s.kind !== "outdoor" ? [s.polygon.outline, ...s.polygon.holes].flat() : [],
    ),
  ];
}

/** How near, in mm, a point must be to a face to sit on it (a T-junction). */
const ON_FACE_MM = 0.5;

/**
 * Where the T-junction ends on the faces turning about `from` go when it moves to `to`: each point
 * sitting on such a face between its ends keeps its distance from the face's end that stays (up to
 * the face's new length), so it stays on the face. By point, as `x,y`.
 */
function tJunctionMoves(
  plan: Plan,
  levelId: string,
  points: readonly Pt[],
  from: Pt,
  to: Pt,
): Map<string, Pt> {
  const moves = new Map<string, Pt>();
  for (const f of plan.wallFaces) {
    if (f.levelId !== levelId || same(f.a, f.b)) continue;
    const fixed = same(f.a, from) ? f.b : same(f.b, from) ? f.a : null;
    if (fixed === null || same(fixed, from)) continue;
    const length = Math.hypot(from.x - fixed.x, from.y - fixed.y);
    const u = { x: (from.x - fixed.x) / length, y: (from.y - fixed.y) / length };
    const newLength = Math.hypot(to.x - fixed.x, to.y - fixed.y);
    if (newLength === 0) continue;
    const v = { x: (to.x - fixed.x) / newLength, y: (to.y - fixed.y) / newLength };
    for (const q of points) {
      if (same(q, fixed) || same(q, from) || moves.has(key(q))) continue;
      const t = (q.x - fixed.x) * u.x + (q.y - fixed.y) * u.y;
      const off = Math.abs((q.x - fixed.x) * u.y - (q.y - fixed.y) * u.x);
      if (t <= 0 || t >= length || off > ON_FACE_MM) continue;
      const d = Math.min(t, newLength);
      moves.set(key(q), { x: Math.round(fixed.x + v.x * d), y: Math.round(fixed.y + v.y * d) });
    }
  }
  return moves;
}

export const pointEdits = {
  /**
   * Move one point of a Level (a corner drag): everything at `from` goes to `to`: the Wall face
   * ends there (so the faces joined there follow), Room divider corners and room corners. The
   * T-junction ends on the faces that turn keep their distance from the face end that stays, so
   * they stay on it. The Walls are paired again around the faces that changed, and the rooms
   * re-trace their loops.
   *
   * `preview: true` is for the frames of a drag: everything moves and pairs as above, but the
   * rooms are not re-traced (it is the slow part); the committed edit, without it, re-traces.
   */
  movePoint(
    plan: Plan,
    { levelId, from, to, preview = false }: { levelId: string; from: Pt; to: Pt; preview?: boolean },
  ): Plan {
    requireLevel(plan, levelId);
    if (!Point.safeParse(to).success) throw new EditError("a point must be on whole millimetres");
    const points = levelPoints(plan, levelId);
    if (!points.some((p) => same(p, from)))
      throw new EditError(`nothing on ${levelId} is at ${from.x}, ${from.y}`);
    const carried = tJunctionMoves(plan, levelId, points, from, to);
    const moveOf: PointMove = (p) => (same(p, from) ? to : (carried.get(key(p)) ?? null));
    const next = moveLevelPoints(plan, levelId, moveOf, { retrace: !preview });
    // A Room divider's end that moved must still lie on a Wall face or another divider.
    next.roomDividers.forEach((d, i) => {
      const old = plan.roomDividers[i];
      if (old === undefined || d === old) return;
      for (const end of [0, d.polyline.length - 1]) {
        if (same(d.polyline[end]!, old.polyline[end]!)) continue;
        if (!isDividerEnd(next, levelId, d.polyline[end]!, d.id)) {
          throw new EditError("A Room divider ends on a Wall face or another divider");
        }
      }
    });
    return next;
  },
} satisfies EditHandlers;
