import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";
import { openingShape } from "./openingShape.ts";

/** What lies under a point on the canvas. Pure; positions are plan millimetres. */

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function insideConvex(p: Point, ring: readonly Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (c === 0) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/**
 * The ID of the Opening of the Level under `point`: inside its cut through the Wall, or within
 * `radiusMm` of its stretch on the face (an unpaired stretch has no cut). Null when none.
 */
export function openingAt(plan: Plan, levelId: string, point: Point, radiusMm: number): string | null {
  const onLevel = new Set(plan.wallFaces.filter((f) => f.levelId === levelId).map((f) => f.id));
  for (const opening of plan.openings) {
    if (!onLevel.has(opening.wallFaceId)) continue;
    const shape = openingShape(plan, opening);
    if (shape === null) continue;
    const near = distanceToSegment(point, shape.gap[0], shape.gap[1]) <= radiusMm;
    if (near || (shape.cut !== null && insideConvex(point, shape.cut))) return opening.id;
  }
  return null;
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
