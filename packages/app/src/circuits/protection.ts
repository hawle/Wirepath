import { breakerRatings, rcdRules, type Circuit, type Edit, type MeterId, type Plan } from "@wirepath/engine";
import { t, type MessageKey } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";

/** How the Circuits page and Project settings name the protection pieces (PRD #256 stories 38, 39, 53). */

const METER_NAMES: Record<MeterId, MessageKey> = {
  main: "meter.main",
  night: "meter.night",
  "h-tariff": "meter.h-tariff",
  other: "meter.other",
};

/** A Meter's name: "Main", "Night", "H-tariff", "Other". */
export const meterName = (id: MeterId): string => t(METER_NAMES[id]);

/**
 * The MCBs the chip and the Inspector offer: B and C curves at the ratings the plan's breaker vs
 * Cross-section rule lists (B10, B16, B20, B25 by default).
 */
export const mcbChoices = (plan: Plan): { readonly curve: "B" | "C"; readonly ratingA: number }[] =>
  (["B", "C"] as const).flatMap((curve) => breakerRatings(plan).map((ratingA) => ({ curve, ratingA })));

/** A breaker as the board reads it: "B16", "C16 3P". */
export const formatBreaker = (b: Circuit["breaker"]): string =>
  `${b.curve}${b.ratingA}${b.poles === 3 ? " 3P" : ""}`;

/** The key of an MCB choice, for selects: "B16". */
export const breakerKey = (b: { curve: string; ratingA: number }): string => `${b.curve}${b.ratingA}`;

/** Apply a protection edit; a refusal shows in the status line. */
export const applyOrRefuse = (edit: Edit): void =>
  toolStatus.getState().setRefusal(sessionStore.getState().applyEdit(edit));

/** Whether the user can pick a Circuit's phase: a 1-phase Circuit on a 3-phase Meter. */
export const phaseChoosable = (plan: Plan, circuit: Circuit): boolean =>
  circuit.phase !== undefined && plan.meters.find((m) => m.id === circuit.meterId)?.phases === 3;

/** A Circuit's phase: "L1"…, or "L1–L3" for a 3-phase Circuit on all three. */
export const formatPhase = (phase: Circuit["phase"]): string =>
  phase === undefined ? t("protection.allPhases") : `L${phase}`;

/** A Circuit's 30 mA protection as its chip reads: "RCD 2", "RCBO", "No RCD". */
export function formatRcd(plan: Plan, circuit: Circuit): string {
  if (circuit.rcd === "rcbo") return t("protection.rcbo");
  if (circuit.rcd === "none") return t("protection.noRcd");
  return plan.rcdGroups.find((g) => g.id === circuit.rcdGroup)?.name ?? t("protection.rcdUnset");
}

/** An RCD as the board and the BOM read it: "40 A 4P · 30 mA type A". */
export const formatRcdSpec = (ratingA: number, poles: number): string =>
  t("protection.rcdSpec", { rating: ratingA, poles });

/** The value of a Circuit's 30 mA choice in selects and dropdowns: an RCD group id, "rcbo" or "none". */
export const rcdValue = (circuit: Circuit): string =>
  circuit.rcd === "group" ? (circuit.rcdGroup ?? "") : circuit.rcd;

/**
 * The 30 mA choices of a Circuit, for its chip and the Inspector: its Meter's RCDs ("RCD 1 · 3 / 6"),
 * a new RCD, its own RCBO and No RCD. Picking one is `setCircuitRcd` with its value.
 */
export function rcdChoices(plan: Plan, circuit: Circuit): { value: string; text: string; count?: string }[] {
  const max = rcdRules(plan).maxCircuits;
  const groups = plan.rcdGroups
    .filter((g) => g.meterId === circuit.meterId)
    .map((g) => ({
      value: g.id,
      text: g.name,
      count: t("protection.rcdCount", {
        count: plan.circuits.filter((c) => c.rcd === "group" && c.rcdGroup === g.id).length,
        max,
      }),
    }));
  return [
    ...groups,
    { value: "new", text: t("protection.newRcd") },
    { value: "rcbo", text: t("protection.rcboOwn") },
    { value: "none", text: t("protection.noRcd") },
  ];
}

/** Set a Circuit's 30 mA protection from a choice's value (one undo step; Locks it). */
export const setRcd = (circuitId: string, to: string): void =>
  applyOrRefuse({ type: "setCircuitRcd", circuitId, to });
