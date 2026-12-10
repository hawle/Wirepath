import type { Warning } from "../derived.ts";
import { deleteWaypointsFix } from "../warning-fixes.ts";
import type { Plan } from "../schema.ts";

/**
 * A Waypoint whose cable is gone (chain reordered, device moved to another Circuit or deleted) is
 * kept, and raises a Warning naming it, with the fix "Delete Waypoint".
 */
export function waypointHasNoCable(plan: Plan): Warning[] {
  const cables = new Set(plan.cables.map((c) => c.id));
  return plan.waypoints
    .filter((w) => !cables.has(w.cableId))
    .map((w) => ({
      ruleId: "waypoint-has-no-cable",
      severity: "warning" as const,
      objectIds: [w.id],
      message: "Waypoint has no cable",
      suggestedFix: [deleteWaypointsFix([w.id])],
    }));
}
