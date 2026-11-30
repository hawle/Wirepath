import { groundLevel } from "../levels.ts";
import { Underlay, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";
import { scaleLevel } from "./scale-level.ts";

type Calibration = Underlay["calibration"];

/** Millimetres per image pixel: the real length over the pixel distance from A to B. */
export function mmPerPixel({ pointA, pointB, realLengthMm }: Calibration): number {
  return realLengthMm / Math.hypot(pointB.x - pointA.x, pointB.y - pointA.y);
}

/** The placement that puts calibration point A on the plan origin, as a new Underlay gets on its first calibration. */
export function originOffset(calibration: Calibration): Underlay["offset"] {
  const scale = mmPerPixel(calibration);
  // `|| 0` turns -0 into 0.
  return {
    x: Math.round(-calibration.pointA.x * scale) || 0,
    y: Math.round(-calibration.pointA.y * scale) || 0,
  };
}

/** Where a pixel of the image lies in the plan, in mm. */
function alignmentInPlan(underlay: Underlay, px: { x: number; y: number }) {
  const scale = mmPerPixel(underlay.calibration);
  return { x: underlay.offset.x + px.x * scale, y: underlay.offset.y + px.y * scale };
}

function requireUnderlay(plan: Plan, levelId: string): Underlay {
  requireLevel(plan, levelId);
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  if (underlay === undefined) throw new EditError(`level ${levelId} has no Underlay`);
  return underlay;
}

/** Why Align to ground Level cannot run for a Level (null when it can). */
export type AlignBlocker = "ground" | "no-underlay" | "own" | "reference";

/**
 * What stops `alignUnderlay` for a Level: it is the ground Level (the reference itself), it has no
 * Underlay, its Underlay has no Alignment point ("own"), or the ground Level's Underlay has none
 * ("reference"). Null when the align can run.
 */
export function alignUnderlayBlocker(plan: Plan, levelId: string): AlignBlocker | null {
  const ground = groundLevel(plan);
  if (ground.id === levelId) return "ground";
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  if (underlay === undefined) return "no-underlay";
  if (underlay.alignmentPoint === undefined) return "own";
  const reference = plan.underlays.find((x) => x.levelId === ground.id);
  if (reference?.alignmentPoint === undefined) return "reference";
  return null;
}

function replaceUnderlay(plan: Plan, next: Underlay): Plan {
  return { ...plan, underlays: plan.underlays.map((u) => (u.levelId === next.levelId ? next : u)) };
}

function checkedMeasurement(value: Calibration, name: string): Calibration {
  const parsed = Underlay.shape.calibration.safeParse(value);
  if (!parsed.success) throw new EditError(`invalid ${name}: ${formatIssues(parsed.error).join("; ")}`);
  const { pointA, pointB } = parsed.data;
  if (pointA.x === pointB.x && pointA.y === pointB.y) {
    throw new EditError(`${name} points A and B are at the same spot`);
  }
  return parsed.data;
}

export const underlayEdits = {
  /**
   * Set a Level's Underlay, replacing the one it had. Only the plan's reference to the image;
   * the image file itself is written by `Project.setUnderlay`, outside the edit.
   */
  setUnderlay(plan: Plan, { underlay }: { underlay: Underlay }): Plan {
    requireLevel(plan, underlay.levelId);
    const parsed = Underlay.safeParse(underlay);
    if (!parsed.success) throw new EditError(`invalid Underlay: ${formatIssues(parsed.error).join("; ")}`);
    const others = plan.underlays.filter((u) => u.levelId !== underlay.levelId);
    return { ...plan, underlays: [...others, parsed.data] };
  },

  /**
   * Recalibrate a Level's Underlay: two new points on a known edge and its real length. The plan
   * origin never moves. With `scalePlan`, everything traced on the Level scales with the image;
   * without it the plan stays and the image scales about point A, so the plan is not touched.
   */
  calibrateUnderlay(
    plan: Plan,
    { levelId, calibration, scalePlan }: { levelId: string; calibration: Calibration; scalePlan: boolean },
  ): Plan {
    const underlay = requireUnderlay(plan, levelId);
    const next = checkedMeasurement(calibration, "calibration");
    const before = mmPerPixel(underlay.calibration);
    const after = mmPerPixel(next);
    if (scalePlan) {
      // The image scales about the origin, like everything on the Level, so they stay aligned.
      const factor = after / before;
      const scaled = scaleLevel(plan, levelId, factor);
      const offset = {
        x: Math.round(underlay.offset.x * factor) || 0,
        y: Math.round(underlay.offset.y * factor) || 0,
      };
      return replaceUnderlay(scaled, { ...underlay, calibration: next, offset });
    }
    // Point A keeps the plan position it has now.
    const offset = {
      x: Math.round(underlay.offset.x + next.pointA.x * (before - after)) || 0,
      y: Math.round(underlay.offset.y + next.pointA.y * (before - after)) || 0,
    };
    return replaceUnderlay(plan, { ...underlay, calibration: next, offset });
  },

  /** Change an Underlay's opacity or move the image on the plan (its offset); the calibration stays. */
  updateUnderlay(
    plan: Plan,
    { levelId, changes }: { levelId: string; changes: Partial<Pick<Underlay, "opacity" | "offset">> },
  ): Plan {
    const underlay = requireUnderlay(plan, levelId);
    const parsed = Underlay.safeParse({ ...underlay, ...changes });
    if (!parsed.success) throw new EditError(`invalid Underlay: ${formatIssues(parsed.error).join("; ")}`);
    return replaceUnderlay(plan, parsed.data);
  },

  /** Set a Level's Alignment point (a pixel on its image), or clear it with null. */
  setAlignmentPoint(
    plan: Plan,
    { levelId, point }: { levelId: string; point: Underlay["alignmentPoint"] | null },
  ): Plan {
    const { alignmentPoint: _old, ...rest } = requireUnderlay(plan, levelId);
    if (point === null) return replaceUnderlay(plan, rest);
    const parsed = Underlay.shape.offset.safeParse(point);
    if (!parsed.success)
      throw new EditError(`invalid Alignment point: ${formatIssues(parsed.error).join("; ")}`);
    return replaceUnderlay(plan, { ...rest, alignmentPoint: parsed.data });
  },

  /**
   * Move a Level's Underlay (only its offset) so its Alignment point lands on the ground Level's
   * Alignment point in plan mm. The ground Level is the lowest one. Wall faces, rooms and devices stay.
   */
  alignUnderlay(plan: Plan, { levelId }: { levelId: string }): Plan {
    requireLevel(plan, levelId);
    const blocker = alignUnderlayBlocker(plan, levelId);
    if (blocker === "ground")
      throw new EditError("the ground Level's Underlay is the reference; it cannot be aligned");
    if (blocker === "no-underlay") throw new EditError(`level ${levelId} has no Underlay`);
    if (blocker === "own") throw new EditError(`level ${levelId} has no Alignment point on its Underlay`);
    const ground = groundLevel(plan);
    if (blocker === "reference")
      throw new EditError(`the ground Level (${ground.id}) has no Alignment point on its Underlay`);
    const underlay = requireUnderlay(plan, levelId);
    const reference = plan.underlays.find((u) => u.levelId === ground.id)!;
    const target = alignmentInPlan(reference, reference.alignmentPoint!);
    const scale = mmPerPixel(underlay.calibration);
    const offset = {
      x: Math.round(target.x - underlay.alignmentPoint!.x * scale) || 0,
      y: Math.round(target.y - underlay.alignmentPoint!.y * scale) || 0,
    };
    return replaceUnderlay(plan, { ...underlay, offset });
  },

  /** Remove a Level's Underlay; what was traced on it stays. The image file stays in the project folder. */
  removeUnderlay(plan: Plan, { levelId }: { levelId: string }): Plan {
    requireUnderlay(plan, levelId);
    return { ...plan, underlays: plan.underlays.filter((u) => u.levelId !== levelId) };
  },

  /** Set the check measurement (a second known edge), or clear it with null. */
  setCheckMeasurement(
    plan: Plan,
    { levelId, measurement }: { levelId: string; measurement: Calibration | null },
  ): Plan {
    const { checkMeasurement: _old, ...rest } = requireUnderlay(plan, levelId);
    if (measurement === null) return replaceUnderlay(plan, rest);
    return replaceUnderlay(plan, {
      ...rest,
      checkMeasurement: checkedMeasurement(measurement, "check measurement"),
    });
  },
} satisfies EditHandlers;
