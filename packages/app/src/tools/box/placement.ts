import { BOX_BELOW_CEILING_MM, type Plan } from "@wirepath/engine";
import { insideRegion } from "../../canvas/geometry.ts";
import type { Point } from "../../view/matrix.ts";

/** How far from the Wall face a box placed by a click stands. */
export const BOX_FROM_FACE_MM = 160;
/** How high an outdoor box goes above the floor. */
const OUTDOOR_HEIGHT_MM = 2000;
/** A click this many pixels from a Wall face snaps to it. */
export const BOX_SNAP_PX = 24;

export interface BoxPlacement {
  readonly spaceId: string;
  readonly position: { x: number; y: number; z: number };
}

/** The nearest Wall face point of the Level to `p`, with the unit direction from it toward `p`. */
function nearestFace(plan: Plan, levelId: string, p: Point) {
  let best: { at: Point; d: number; toward: Point } | null = null;
  for (const f of plan.wallFaces) {
    if (f.levelId !== levelId) continue;
    const dx = f.b.x - f.a.x;
    const dy = f.b.y - f.a.y;
    const l = Math.hypot(dx, dy) || 1;
    const t = Math.max(0, Math.min(1, ((p.x - f.a.x) * dx + (p.y - f.a.y) * dy) / (l * l)));
    const at = { x: f.a.x + t * dx, y: f.a.y + t * dy };
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (best === null || d < best.d)
      best = {
        at,
        d,
        toward: d === 0 ? { x: -dy / l, y: dx / l } : { x: (p.x - at.x) / d, y: (p.y - at.y) / d },
      };
  }
  return best;
}

/**
 * Where a click puts a box: in the room under the click (30 cm below the ceiling, beside the Wall
 * face when the click is within reach of one), or outdoors beside an exterior Wall (the Level's
 * Outdoor area, 2 m up). Null when the click is in neither.
 */
export function boxPlacement(plan: Plan, levelId: string, p: Point, reachMm: number): BoxPlacement | null {
  const level = plan.levels.find((l) => l.id === levelId);
  if (level === undefined) return null;
  const face = nearestFace(plan, levelId, p);
  const near = face !== null && face.d <= reachMm ? face : null;
  const at =
    near === null
      ? p
      : {
          x: near.at.x + near.toward.x * BOX_FROM_FACE_MM,
          y: near.at.y + near.toward.y * BOX_FROM_FACE_MM,
        };
  const room = plan.spaces.find(
    (s) => s.levelId === levelId && s.kind === "room" && insideRegion(s.polygon, at),
  );
  if (room !== undefined)
    return {
      spaceId: room.id,
      position: {
        x: Math.round(at.x),
        y: Math.round(at.y),
        z: level.elevationMm + level.ceilingHeightMm - BOX_BELOW_CEILING_MM,
      },
    };
  const outdoor = plan.spaces.find((s) => s.levelId === levelId && s.kind === "outdoor");
  if (near === null || outdoor === undefined) return null;
  return {
    spaceId: outdoor.id,
    position: {
      x: Math.round(at.x),
      y: Math.round(at.y),
      z: level.elevationMm + Math.min(OUTDOOR_HEIGHT_MM, level.ceilingHeightMm - BOX_BELOW_CEILING_MM),
    },
  };
}
