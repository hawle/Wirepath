import type { Derived, Warning } from "./derived.ts";
import { cableCoreOverflow, cableTooFewCores, switchOnTwoCircuits } from "./rules/cable-warnings.ts";
import { lockedOrderOverLimit, noCatalogCable } from "./rules/circuit-warnings.ts";
import { atticAreaOutsideBuilding } from "./rules/attic-area-outside-building.ts";
import { checkMeasurementOff } from "./rules/check-measurement.ts";
import { deviceInOpening, deviceOutsideRoom } from "./rules/device-warnings.ts";
import { openingStraddlesWalls, openingsOverlap, openingTallerThanRoom } from "./rules/opening-warnings.ts";
import { roofNoEaves } from "./rules/roof-no-eaves.ts";
import { roofTooSteep } from "./rules/roof-too-steep.ts";
import { roomNotEnclosed } from "./rules/room-not-enclosed.ts";
import { waypointHasNoCable } from "./rules/waypoint-has-no-cable.ts";
import {
  assessedLoadVsBreaker,
  breakerVsCrossSection,
  ipRatingByRoomType,
  mainFuseExceeded,
  meterWithoutRcd,
  missing30mA,
  outletsPerCircuit,
  phaseImbalance,
  rcdGroupWarnings,
  voltageDropOver,
} from "./rules/protection-checks.ts";
import { ruleUnverified } from "./rule-numbers.ts";
import type { Plan } from "./schema.ts";
import { lightNotSwitched, switchGangUnlinked } from "./switch-links.ts";

/** One Warning rule: every Warning it raises for the Plan, each listing its objects in `objectIds`. */
type WarningRule = (plan: Plan) => Warning[];

/** The devices of a board type. */
const boardsOf = (plan: Plan) => {
  const boardTypes = new Set(plan.catalog.deviceTypes.filter((d) => d.kind === "board").map((d) => d.id));
  return plan.devices.filter((d) => boardTypes.has(d.type));
};

/** Milestone 2 has exactly one main board, so a Plan without a device of a board type lacks it. */
const noMainBoard: WarningRule = (plan) => {
  if (boardsOf(plan).length > 0) return [];
  return [{ ruleId: "no-main-board", severity: "info", objectIds: [], message: "No main board" }];
};

/** A project has one main board; a plan file can still hold more (placing a second is refused). */
const moreThanOneBoard: WarningRule = (plan) => {
  const boards = boardsOf(plan);
  if (boards.length < 2) return [];
  return [
    {
      ruleId: "more-than-one-board",
      severity: "warning",
      objectIds: boards.map((b) => b.id),
      message: "More than one main board",
    },
  ];
};

/**
 * Pairing (pairing.ts) makes a Wall of one face for every stretch of a face with no partner that
 * is not inside another Wall's band; each is a Warning. It lists the Wall, then its face.
 */
const unpairedWallFace: WarningRule = (plan) =>
  plan.walls.flatMap((wall) => {
    if (wall.faceIds.length !== 1) return [];
    const span = wall.spans[0];
    return [
      {
        ruleId: "unpaired-wall-face",
        severity: "warning",
        objectIds: [wall.id, wall.faceIds[0]],
        params: { lengthMm: span.toMm - span.fromMm },
        message: "Unpaired Wall face stretch",
      },
    ];
  });

/**
 * Every Warning rule. To add one, write a WarningRule (in its own module when it grows) and add
 * it here; `derive` runs them in this order.
 */
const WARNING_RULES: readonly WarningRule[] = [
  noMainBoard,
  moreThanOneBoard,
  lightNotSwitched,
  switchGangUnlinked,
  switchOnTwoCircuits,
  cableCoreOverflow,
  cableTooFewCores,
  lockedOrderOverLimit,
  noCatalogCable,
  breakerVsCrossSection,
  voltageDropOver,
  assessedLoadVsBreaker,
  outletsPerCircuit,
  mainFuseExceeded,
  phaseImbalance,
  missing30mA,
  meterWithoutRcd,
  rcdGroupWarnings,
  ipRatingByRoomType,
  checkMeasurementOff,
  unpairedWallFace,
  roofNoEaves,
  roomNotEnclosed,
  openingStraddlesWalls,
  openingsOverlap,
  openingTallerThanRoom,
  atticAreaOutsideBuilding,
  deviceOutsideRoom,
  deviceInOpening,
  roofTooSteep,
  waypointHasNoCable,
];

/**
 * The rule set rule a Warning comes from, for its Unverified mark (PRD #256 story 69); undefined
 * for a Warning no `verify` rule stands behind.
 */
function ruleOfWarning(warning: Warning): string | undefined {
  switch (warning.ruleId) {
    case "breaker-vs-cross-section":
    case "voltage-drop":
    case "assessed-load-vs-breaker":
    case "outlets-per-circuit":
    case "rcd-30ma":
    case "ip-rating-by-room-type":
      return warning.ruleId;
    case "locked-order-over-limit":
      return warning.params?.limit === "outlets" ? "outlets-per-circuit" : "assessed-load-vs-breaker";
    case "phase-imbalance":
      return "phase-balance";
    case "main-fuse-exceeded":
      return "main-fuse";
    default:
      return undefined;
  }
}

/** The Warnings with the Unverified mark on those whose rule the project has not confirmed. */
function markUnverified(plan: Plan, warnings: Warning[]): Warning[] {
  const unverified = new Map<string, boolean>();
  return warnings.map((warning) => {
    const ruleId = ruleOfWarning(warning);
    if (ruleId === undefined) return warning;
    let mark = unverified.get(ruleId);
    if (mark === undefined) unverified.set(ruleId, (mark = ruleUnverified(plan, ruleId)));
    return mark ? { ...warning, unverified: true } : warning;
  });
}

const cache = new WeakMap<Plan, Derived>();

/**
 * Everything recomputed from a Plan. Cached per Plan value: the same Plan object gives the same
 * Derived object, and an edited Plan (a new object) is recomputed.
 */
export function derive(plan: Plan): Derived {
  let derived = cache.get(plan);
  if (derived === undefined) {
    derived = {
      warnings: markUnverified(
        plan,
        WARNING_RULES.flatMap((rule) => rule(plan)),
      ),
    };
    cache.set(plan, derived);
  }
  return derived;
}
