import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";
import { snapPoint, type SnapKind, type SnapResult } from "./snapping.ts";

/**
 * Where a face dragged by its midpoint handle goes: straight across, along its normal (-dy, dx),
 * never along it. The midpoint stays on the normal through where it was and snaps where another
 * face's line (or its extension) crosses that normal, or where it lines up with a corner that does
 * not move; otherwise the distance goes in 1 cm steps. Alt turns snapping off (whole mm). Pure.
 */

type WallFace = Plan["wallFaces"][number];

/** How near, in pixels, the midpoint must come to a line or corner to snap to it. */
export const FACE_MOVE_SNAP_PX = 10;
/** The step the distance goes in when nothing is in reach, in mm. */
export const FACE_MOVE_STEP_MM = 10;

const SNAPS: readonly SnapKind[] = ["endpoint", "face", "extension", "alignment"];

export interface FaceMoveDrag {
  /** The face as it was when the drag began. */
  readonly face: WallFace;
  /** Where the pointer took the handle. */
  readonly grab: Point;
  /** The Level's faces as they were when the drag began. */
  readonly faces: Plan["wallFaces"];
  readonly levelId: string;
}

export interface FaceMove {
  /** How far the face moves along its normal, in mm (negative: the other way). */
  readonly distanceMm: number;
  /** Where its midpoint lands. */
  readonly mid: Point;
  readonly snap: SnapResult;
}

/** The face's midpoint, where its handle is drawn. */
export const midpointOf = (face: WallFace): Point => ({
  x: (face.a.x + face.b.x) / 2,
  y: (face.a.y + face.b.y) / 2,
});

/** The face's unit normal (-dy, dx); the engine's moveFace counts its distance along it. */
export function normalOf(face: WallFace): Point {
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y) || 1;
  return { x: -(face.b.y - face.a.y) / length, y: (face.b.x - face.a.x) / length };
}

/** Is `p` on the face, between its ends (a T-junction end or one of its own ends)? */
function onFace(face: WallFace, p: Point): boolean {
  const dx = face.b.x - face.a.x;
  const dy = face.b.y - face.a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return false;
  const t = ((p.x - face.a.x) * dx + (p.y - face.a.y) * dy) / length;
  const off = Math.abs((p.x - face.a.x) * dy - (p.y - face.a.y) * dx) / length;
  return t >= -0.5 && t <= length + 0.5 && off <= 0.5;
}

export function faceMove(
  cursor: Point,
  { face, grab, faces, levelId }: FaceMoveDrag,
  { scale, alt }: { scale: number; alt: boolean },
): FaceMove {
  const n = normalOf(face);
  const mid = midpointOf(face);
  const raw = (cursor.x - grab.x) * n.x + (cursor.y - grab.y) * n.y;
  // The faces that move with it (joined at its ends, or ending on it) are no targets, but the ends
  // they keep are corners to line up with.
  const moving = faces.filter(
    (f) => f.levelId === levelId && (f.id === face.id || onFace(face, f.a) || onFace(face, f.b)),
  );
  const kept = moving.flatMap((f) => (f.id === face.id ? [] : [onFace(face, f.a) ? f.b : f.a]));
  const snap = snapPoint(
    { x: mid.x + n.x * raw, y: mid.y + n.y * raw },
    {
      faces,
      levelId,
      radiusMm: FACE_MOVE_SNAP_PX / scale,
      ignoreFaceIds: moving.map((f) => f.id),
      points: kept,
      snaps: SNAPS,
      off: alt,
      along: { origin: mid, dir: n },
    },
  );
  const distanceMm =
    snap.kind !== null
      ? Math.round((snap.point.x - mid.x) * n.x + (snap.point.y - mid.y) * n.y)
      : alt
        ? Math.round(raw)
        : Math.round(raw / FACE_MOVE_STEP_MM) * FACE_MOVE_STEP_MM;
  return { distanceMm, mid: { x: mid.x + n.x * distanceMm, y: mid.y + n.y * distanceMm }, snap };
}
