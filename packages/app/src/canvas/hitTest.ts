import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";

/** What lies under a point on the canvas. Pure; positions are plan millimetres. */

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The ID of the Wall face of the Level nearest to `point` within `radiusMm`, or null. */
export function faceAt(
  faces: Plan["wallFaces"],
  levelId: string,
  point: Point,
  radiusMm: number,
): string | null {
  let best: { id: string; d: number } | null = null;
  for (const face of faces) {
    if (face.levelId !== levelId) continue;
    const d = distanceToSegment(point, face.a, face.b);
    if (d <= radiusMm && (best === null || d < best.d)) best = { id: face.id, d };
  }
  return best?.id ?? null;
}
