import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";
import { snapPoint, type SnapKind, type SnapResult } from "./snapping.ts";

/**
 * Where a dragged corner lands. Pure; positions are plan millimetres, tolerances pixels.
 *
 * The corner sticks to the line of a face that meets there (sliding along it keeps that face
 * straight): it catches the line within CATCH_PX of the cursor and lets go only past RELEASE_PX,
 * so it is easy to catch and harder to leave. On the line it snaps where other lines cross it
 * (faces, their extensions) and where it lines up with a corner; off every line it snaps like a
 * drawn point (corners, faces, extensions, alignment), else it moves freely. Alt turns all of
 * it off.
 */

/** How near, in pixels, the cursor must come to a face's line to catch it. */
export const CATCH_PX = 16;
/** How far, in pixels, the cursor must pull away from a caught line to let go of it. */
export const RELEASE_PX = 26;
/** How near, in pixels, a snap target must be. */
export const CORNER_SNAP_RADIUS_PX = 10;

const SNAPS: readonly SnapKind[] = ["endpoint", "face", "extension", "alignment"];

/** The line of a face meeting at the corner: through the corner, along the face. */
export interface CornerLine {
  /** The face's ID. */
  readonly id: string;
  readonly origin: Point;
  /** Unit direction, from the face's end that stays toward the corner. */
  readonly dir: Point;
}

/** A corner drag: the faces of the Plan it began from, the corner, and the line it is stuck to. */
export interface CornerDrag {
  readonly faces: Plan["wallFaces"];
  readonly levelId: string;
  /** Where the corner was when the drag began. */
  readonly hold: Point;
  /** The ID of the face whose line the corner is stuck to, or null. */
  readonly stuckId: string | null;
}

export interface CornerSnap {
  readonly snap: SnapResult;
  /** The line the corner is stuck to now; null when it moves freely. */
  readonly line: CornerLine | null;
}

const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;

/** The lines of the faces of the Level that end at `hold`. */
export function cornerLines(faces: Plan["wallFaces"], levelId: string, hold: Point): CornerLine[] {
  return faces.flatMap((f): CornerLine[] => {
    if (f.levelId !== levelId) return [];
    const other = same(f.a, hold) ? f.b : same(f.b, hold) ? f.a : null;
    if (other === null) return [];
    const length = Math.hypot(hold.x - other.x, hold.y - other.y);
    if (length === 0) return [];
    return [
      { id: f.id, origin: hold, dir: { x: (hold.x - other.x) / length, y: (hold.y - other.y) / length } },
    ];
  });
}

const distanceToLine = (p: Point, line: CornerLine) =>
  Math.abs((p.x - line.origin.x) * line.dir.y - (p.y - line.origin.y) * line.dir.x);

/** The line the corner sticks to with the cursor at `cursor`, or null. */
function stickyLine(cursor: Point, lines: readonly CornerLine[], stuckId: string | null, scale: number) {
  const stuck = lines.find((l) => l.id === stuckId);
  if (stuck !== undefined && distanceToLine(cursor, stuck) * scale <= RELEASE_PX) return stuck;
  let best: { line: CornerLine; d: number } | null = null;
  for (const line of lines) {
    const d = distanceToLine(cursor, line) * scale;
    if (d <= CATCH_PX && (best === null || d < best.d)) best = { line, d };
  }
  return best?.line ?? null;
}

/** Where the dragged corner lands with the cursor at `cursor`, and the line it is stuck to. */
export function cornerSnap(
  cursor: Point,
  { faces, levelId, hold, stuckId }: CornerDrag,
  { scale, alt }: { scale: number; alt: boolean },
): CornerSnap {
  const lines = cornerLines(faces, levelId, hold);
  const line = alt ? null : stickyLine(cursor, lines, stuckId, scale);
  const moving = new Set(lines.map((l) => l.id));
  // The faces that move are no targets, but the ends they keep are corners to line up with.
  const kept = faces.flatMap((f) => (moving.has(f.id) ? [same(f.a, hold) ? f.b : f.a] : []));
  const snap = snapPoint(cursor, {
    faces,
    levelId,
    radiusMm: CORNER_SNAP_RADIUS_PX / scale,
    ignoreFaceIds: [...moving],
    points: kept,
    snaps: SNAPS,
    off: alt,
    ...(line === null ? {} : { along: { origin: line.origin, dir: line.dir } }),
  });
  return { snap, line };
}
