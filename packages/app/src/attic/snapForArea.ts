import type { SnapResult } from "../canvas/snapping.ts";
import { sessionStore } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import { snapAreaPoint, type BandLines } from "./areaSnap.ts";
import { atticView } from "./atticStore.ts";
import { headroomShading } from "./headroomShading.ts";

/** How near, in pixels, a corner of an Attic area must be to a target to snap to it. */
export const AREA_SNAP_RADIUS_PX = 10;

/** The Headroom band lines of the active Level: only while the shading is shown, and only on a gable roof with Eave faces. */
function bandLines(): BandLines | null {
  const { plan, activeLevelId } = sessionStore.getState();
  if (plan === null || activeLevelId === null || !atticView.getState().headroomShown) return null;
  const shading = headroomShading(plan, activeLevelId);
  if (shading === null || shading.kind !== "eaves") return null;
  return { eaves: shading.eaves, radiiMm: [shading.noAccessRadiusMm, shading.crawlRadiusMm] };
}

export interface AreaSnapOptions {
  /** An area to leave out as a target: the one being edited. */
  readonly ignoreAreaId?: string;
  /** The corners drawn so far. */
  readonly draft?: readonly Point[];
  /** Where the segment being drawn starts. */
  readonly from?: Point;
}

/** Snap a point for the active Level's Attic areas, reading the Plan and the view from the session. */
export function snapForArea(
  cursor: Point,
  pointer: { scale: number; alt: boolean; shift?: boolean },
  options: AreaSnapOptions = {},
): SnapResult {
  const { plan, activeLevelId } = sessionStore.getState();
  const levelId = activeLevelId ?? "";
  return snapAreaPoint(cursor, {
    levelId,
    faces: plan?.wallFaces ?? [],
    areas: (plan?.atticAreas ?? [])
      .filter((a) => a.levelId === levelId && a.id !== options.ignoreAreaId)
      .map((a) => a.polygon),
    ...(options.draft === undefined ? {} : { draft: options.draft }),
    ...(options.from === undefined ? {} : { from: options.from }),
    bands: bandLines(),
    radiusMm: AREA_SNAP_RADIUS_PX / pointer.scale,
    alt: pointer.alt,
    shift: pointer.shift ?? false,
  });
}
