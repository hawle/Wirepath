import type { Circuit, Edit, MeterId, Plan } from "@wirepath/engine";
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

/** The MCBs the chip and the Inspector offer: B and C curves, 6 A to 25 A (the catalog cables' range). */
export const MCB_CHOICES: readonly { readonly curve: "B" | "C"; readonly ratingA: number }[] = (
  ["B", "C"] as const
).flatMap((curve) => [6, 10, 13, 16, 20, 25].map((ratingA) => ({ curve, ratingA })));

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
