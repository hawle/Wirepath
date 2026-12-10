import type { WarningFix } from "./derived.ts";

/*
 * Builders for the fixes a Warning offers (`Warning.suggestedFix`). A rule that has a fix builds
 * it here, so the same fix reads the same on every Warning that offers it. Add one: a function
 * returning `{id, label, edit}`; the app adds its `warningFix.<id>` text.
 */

/** Delete the given Waypoints (one edit, one undo step). */
export function deleteWaypointsFix(waypointIds: readonly string[]): WarningFix {
  return {
    id: "delete-waypoints",
    label: waypointIds.length === 1 ? "Delete Waypoint" : "Delete Waypoints",
    edit: { type: "removeWaypoints", waypointIds: [...waypointIds] },
  };
}
