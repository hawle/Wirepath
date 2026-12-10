import type { WarningFix } from "./derived.ts";
import type { Circuit, MeterId, RcdGroup } from "./schema.ts";

/*
 * Builders for the fixes a Warning offers (`Warning.suggestedFix`). A rule that has a fix builds
 * it here, so the same fix reads the same on every Warning that offers it. Add one: a function
 * returning `{id, label, params, edit}` and its id in WARNING_FIX_IDS; the app has its
 * `warningFix.<id>` text, filled from `params`.
 * Each fix is one Plan edit (one undo step) that Locks only the field it changes (PRD #256 story 62).
 */

/** The id of every fix built here: the app has `warningFix.<id>` text for each. */
export const WARNING_FIX_IDS = [
  "delete-waypoints",
  "use-breaker",
  "use-cross-section",
  "split-circuit",
  "add-to-rcd",
  "use-rcbo",
  "set-ip",
  "rebalance-phases",
  "repropose-rcd-groups",
] as const;

/** Delete the given Waypoints (one edit, one undo step). */
export function deleteWaypointsFix(waypointIds: readonly string[]): WarningFix {
  return {
    id: "delete-waypoints",
    label: waypointIds.length === 1 ? "Delete Waypoint" : "Delete Waypoints",
    params: { count: waypointIds.length },
    edit: { type: "removeWaypoints", waypointIds: [...waypointIds] },
  };
}

/** A Cross-section for a label: 1.5, 2.5, 4. */
const mm2 = (n: number) => `${n} mm²`;

/** "Use B10": the Circuit's breaker set to that rating (same curve), Locking its breaker. */
export function useBreakerFix(
  circuitId: string,
  breaker: Pick<Circuit["breaker"], "curve">,
  ratingA: number,
): WarningFix {
  return {
    id: "use-breaker",
    label: `Use ${breaker.curve}${ratingA}`,
    params: { breaker: `${breaker.curve}${ratingA}` },
    edit: { type: "setCircuitBreaker", circuitId, curve: breaker.curve, ratingA },
  };
}

/** "Use 2.5 mm²": the Circuit's Cross-section set, Locking its Cross-section. */
export function useCrossSectionFix(circuitId: string, crossSectionMm2: number): WarningFix {
  return {
    id: "use-cross-section",
    label: `Use ${mm2(crossSectionMm2)}`,
    params: { mm2: crossSectionMm2 },
    edit: { type: "setCircuitCrossSection", circuitId, crossSectionMm2 },
  };
}

/** "Split circuit": the Circuit split as any Circuit over a limit is (its locks and Locked order cleared). */
export function splitCircuitFix(circuitId: string): WarningFix {
  return { id: "split-circuit", label: "Split circuit", edit: { type: "splitCircuit", circuitId } };
}

/**
 * "Add to RCD n": the Circuit put under an RCD group, Locking its 30 mA choice: the given group,
 * or a new RCD (named `newName`) when none may take it.
 */
export function addToRcdFix(circuitId: string, to: RcdGroup | { newName: string }): WarningFix {
  const existing = "id" in to;
  return {
    id: "add-to-rcd",
    label: `Add to ${existing ? to.name : to.newName}`,
    params: { rcd: existing ? to.name : to.newName },
    edit: { type: "setCircuitRcd", circuitId, to: existing ? to.id : "new" },
  };
}

/** "Use RCBO": with RCBO per circuit on, the Circuit gets its own RCBO, Locking its 30 mA choice. */
export function useRcboFix(circuitId: string): WarningFix {
  return { id: "use-rcbo", label: "Use RCBO", edit: { type: "setCircuitRcd", circuitId, to: "rcbo" } };
}

/** "Set IP44": the device's IP rating override. */
export function setIpFix(deviceId: string, ipRating: number): WarningFix {
  return {
    id: "set-ip",
    label: `Set IP${ipRating}`,
    params: { ip: ipRating },
    edit: { type: "updateDevice", deviceId, changes: { overrides: { ipRating } } },
  };
}

/** "Rebalance phases": the unlocked phases of one Meter placed again. */
export function rebalancePhasesFix(meterId: MeterId): WarningFix {
  return { id: "rebalance-phases", label: "Rebalance phases", edit: { type: "rebalancePhases", meterId } };
}

/** "Re-propose RCD groups": the one fix that unlocks: RCD group locks cleared, the groups proposed again. */
export function reproposeRcdGroupsFix(): WarningFix {
  return { id: "repropose-rcd-groups", label: "Re-propose RCD groups", edit: { type: "reproposeRcdGroups" } };
}
