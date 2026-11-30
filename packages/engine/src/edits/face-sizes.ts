import { MAX_WALL_THICKNESS_MM, MIN_WALL_THICKNESS_MM } from "../pairing.ts";
import type { Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";
import {
  key,
  levelPoints,
  moveLevelPoints,
  ON_FACE_MM,
  same,
  tJunctionMoves,
  type PointMove,
} from "./points.ts";

/*
 * Exact sizes for Wall faces: move a face straight across, set its length and direction, set a
 * Wall's thickness. All are built on moveLevelPoints, so everything at a moved point follows as
 * with a corner drag: joined faces, T-junction ends, Room divider corners and room corners;
 * Openings and wall devices keep their place along their face and are pulled back onto a face
 * that got too short for them. The Walls pair again and the rooms re-trace.
 */

type Pt = { x: number; y: number };
type WallFace = Plan["wallFaces"][number];

const round = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });

function requireFace(plan: Plan, faceId: string): WallFace {
  const face = plan.wallFaces.find((f) => f.id === faceId);
  if (face === undefined) throw new EditError(`Wall face ${faceId} does not exist`);
  return face;
}

/** The face's unit direction (a to b), its normal (-dy, dx) and its length. */
function frameOf(face: WallFace) {
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  const u = { x: (face.b.x - face.a.x) / length, y: (face.b.y - face.a.y) / length };
  return { u, n: { x: -u.y, y: u.x }, length };
}

/** The stored points of the face's Level that sit on it, its ends included. */
function pointsOnFace(points: readonly Pt[], face: WallFace): Pt[] {
  const { u, length } = frameOf(face);
  return points.filter((q) => {
    const t = (q.x - face.a.x) * u.x + (q.y - face.a.y) * u.y;
    const off = Math.abs((q.x - face.a.x) * u.y - (q.y - face.a.y) * u.x);
    return t >= -ON_FACE_MM && t <= length + ON_FACE_MM && off <= ON_FACE_MM;
  });
}

/**
 * Move the points on `face` (its ends and the T-junction ends on it) where `place` puts them,
 * and the T-junction ends on the faces joined at its ends along with those faces.
 */
function moveFacePoints(
  plan: Plan,
  face: WallFace,
  place: (p: Pt) => Pt,
  options: { retrace?: boolean } = {},
): Plan {
  const points = levelPoints(plan, face.levelId);
  const moves = new Map<string, Pt>();
  for (const q of pointsOnFace(points, face)) moves.set(key(q), round(place(q)));
  // The faces joined at the ends turn about their other end; what sits on them stays on them.
  for (const end of [face.a, face.b]) {
    const to = moves.get(key(end))!;
    for (const [k, q] of tJunctionMoves(plan, face.levelId, points, end, to, face.id)) {
      if (!moves.has(k)) moves.set(k, q);
    }
  }
  const moveOf: PointMove = (p) => moves.get(key(p)) ?? null;
  return moveLevelPoints(plan, face.levelId, moveOf, options);
}

export const faceSizeEdits = {
  /**
   * Move a Wall face straight across by `distanceMm` along its normal (-dy, dx), never along it.
   * Its ends and the T-junction ends on it move with it, so the faces joined to it follow; the
   * T-junction ends on those faces stay on them. `preview: true` (the frames of a drag) skips the
   * room re-trace; the committed edit re-traces.
   */
  moveFace(
    plan: Plan,
    { faceId, distanceMm, preview = false }: { faceId: string; distanceMm: number; preview?: boolean },
  ): Plan {
    const face = requireFace(plan, faceId);
    if (!Number.isFinite(distanceMm)) throw new EditError("a face moves by a number of millimetres");
    if (Math.round(distanceMm) === 0) return plan;
    const { n } = frameOf(face);
    const d = distanceMm;
    return moveFacePoints(plan, face, (q) => ({ x: q.x + n.x * d, y: q.y + n.y * d }), {
      retrace: !preview,
    });
  },

  /**
   * Set a Wall face's length: its end `b` moves along the face, `a` stays. Everything at `b` follows
   * as with a corner drag (the faces joined there, divider and room corners). The T-junction ends
   * on the face stay; those past a shorter face's new end are left where they are.
   */
  setFaceLength(plan: Plan, { faceId, lengthMm }: { faceId: string; lengthMm: number }): Plan {
    const face = requireFace(plan, faceId);
    if (!Number.isFinite(lengthMm) || Math.round(lengthMm) <= 0)
      throw new EditError("a Wall face's length must be above zero");
    const { u } = frameOf(face);
    return moveEnd(plan, face, { x: face.a.x + u.x * lengthMm, y: face.a.y + u.y * lengthMm });
  },

  /**
   * Set a Wall face's direction: it turns about its end `a` to `angleDeg`, counted counter-clockwise
   * as seen on screen from the plan's x axis (the plan's y axis points down on screen, so 90° points
   * to -y). Its length stays; `b` moves as in setFaceLength.
   */
  setFaceDirection(plan: Plan, { faceId, angleDeg }: { faceId: string; angleDeg: number }): Plan {
    const face = requireFace(plan, faceId);
    if (!Number.isFinite(angleDeg)) throw new EditError("a direction must be a number of degrees");
    const { length } = frameOf(face);
    const angle = (angleDeg * Math.PI) / 180;
    return moveEnd(plan, face, {
      x: face.a.x + Math.cos(angle) * length,
      y: face.a.y - Math.sin(angle) * length,
    });
  },

  /**
   * Set a two-face Wall's thickness: `keepFaceId` stays where it is and the Wall's other face is
   * rebuilt parallel to it, `thicknessMm` away on the side it was on. Every point on the rebuilt
   * face (its ends and the T-junction ends on it) moves straight onto the new line, so the faces
   * joined to it follow. Refused for an unpaired stretch (it has no partner face to move) and for a
   * thickness outside 5–70 cm, where the faces would no longer pair into a Wall.
   */
  setWallThickness(
    plan: Plan,
    { wallId, keepFaceId, thicknessMm }: { wallId: string; keepFaceId: string; thicknessMm: number },
  ): Plan {
    const wall = plan.walls.find((w) => w.id === wallId);
    if (wall === undefined) throw new EditError(`Wall ${wallId} does not exist`);
    if (wall.faceIds.length !== 2)
      throw new EditError("an unpaired stretch has no partner face; trace the other face first");
    if (!wall.faceIds.includes(keepFaceId))
      throw new EditError(`Wall face ${keepFaceId} is not a face of Wall ${wallId}`);
    if (!(thicknessMm >= MIN_WALL_THICKNESS_MM && thicknessMm <= MAX_WALL_THICKNESS_MM))
      throw new EditError(
        `a Wall is ${MIN_WALL_THICKNESS_MM / 10}–${MAX_WALL_THICKNESS_MM / 10} cm thick; its faces would not pair`,
      );
    const kept = requireFace(plan, keepFaceId);
    const partner = requireFace(
      plan,
      wall.faceIds.find((id) => id !== keepFaceId)!,
    );
    const { u, n } = frameOf(kept);
    const mid = { x: (partner.a.x + partner.b.x) / 2, y: (partner.a.y + partner.b.y) / 2 };
    const side = (mid.x - kept.a.x) * n.x + (mid.y - kept.a.y) * n.y < 0 ? -1 : 1;
    const offset = { x: n.x * side * thicknessMm, y: n.y * side * thicknessMm };
    // A point of the partner face: its foot on the kept face's line, then across by the thickness.
    const place = (q: Pt): Pt => {
      const t = (q.x - kept.a.x) * u.x + (q.y - kept.a.y) * u.y;
      return { x: kept.a.x + u.x * t + offset.x, y: kept.a.y + u.y * t + offset.y };
    };
    return moveFacePoints(plan, partner, place);
  },
} satisfies EditHandlers;

/**
 * Move the face's end `b` to `to` (whole mm), `a` staying. Everything at `b` goes with it, and the
 * T-junction ends on the faces joined at `b` stay on them, as with a corner drag. The T-junction
 * ends on the face itself keep their distance from `a` as it turns; when it gets shorter, those past
 * its new end stay where they are (pulling them onto the new end would fold the walls meeting it
 * onto one point).
 */
function moveEnd(plan: Plan, face: WallFace, to: Pt): Plan {
  const target = round(to);
  if (same(target, face.b)) return plan;
  if (same(target, face.a)) throw new EditError("a Wall face's length must be above zero");
  const points = levelPoints(plan, face.levelId);
  const moves = new Map<string, Pt>([[key(face.b), target]]);
  const { u } = frameOf(face);
  const newLength = Math.hypot(target.x - face.a.x, target.y - face.a.y);
  const v = { x: (target.x - face.a.x) / newLength, y: (target.y - face.a.y) / newLength };
  for (const q of pointsOnFace(points, face)) {
    if (same(q, face.a) || same(q, face.b)) continue;
    const t = (q.x - face.a.x) * u.x + (q.y - face.a.y) * u.y;
    if (t >= newLength) continue;
    moves.set(key(q), round({ x: face.a.x + v.x * t, y: face.a.y + v.y * t }));
  }
  for (const [k, q] of tJunctionMoves(plan, face.levelId, points, face.b, target, face.id)) {
    if (!moves.has(k)) moves.set(k, q);
  }
  return moveLevelPoints(plan, face.levelId, (p) => moves.get(key(p)) ?? null);
}
