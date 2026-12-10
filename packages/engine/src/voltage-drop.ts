import { cableSlackMm } from "./bom/cables.ts";
import { farthestWays } from "./circuit-length.ts";
import { circuitLoads } from "./circuit-load.ts";
import { compareIds } from "./ids.ts";
import { ruleNumber } from "./rule-numbers.ts";
import type { Plan } from "./schema.ts";

/*
 * A Circuit's voltage drop (PRD #256 stories 58, 59, 38; spec "Rules and validation"), from its
 * route: MSZ HD 60364-5-52 Annex G with cos φ = 1 and no reactance (all final circuits are below
 * 50 mm²; docs/research/voltage-drop-protection.md §1):
 *
 *   Δu % = 100 · b · (ρ1 / S) · L · I_B / U0
 *
 * - b = 2 on a 1-phase Circuit, 1 on a 3-phase one; ρ1 = 0.0225 Ω·mm²/m (copper at service temperature).
 * - I_B is the assessed load current, not the breaker rating; per phase on a 3-phase Circuit.
 * - L runs from the board to the Circuit's farthest device along its own cables: route + box slack
 *   per box end + board slack at the board, no waste (the BOM's slack, never its waste).
 * - The Upstream drop (meter → board) is added before the limit applies. Limits: lights 3 %, the
 *   rest 5 %. Unrouted cables are not checked: L is the longest routed way, leaving out a load whose
 *   way is unrouted; with nothing routed the drop is unknown.
 * The numbers are rule numbers (`upstreamDropPercent`, `voltage-drop.maxDropPercentLighting`,
 * `voltage-drop.maxDropPercentOther`). The Warning and its fix are #274's, read off `over`.
 */

/** ρ1 of copper in Ω·mm²/m: 1.25 × 0.018 (Annex G). */
export const COPPER_RESISTIVITY = 0.0225;

/** One Circuit's voltage drop with every number of its formula. */
export interface VoltageDrop {
  readonly circuitId: string;
  /** 2 on a 1-phase Circuit, 1 on a 3-phase one. */
  readonly b: 1 | 2;
  readonly crossSectionMm2: number;
  /** ρ1 / S in mΩ/m. */
  readonly resistanceMohmPerM: number;
  /** L in mm: route + slack to the farthest device with a routed way; null when none is routed. */
  readonly lengthMm: number | null;
  readonly farthestDeviceId: string | null;
  /** I_B in A: assessed load / (U0 × phases). */
  readonly currentA: number;
  /** U0 in V. */
  readonly voltageV: number;
  /** The Circuit's own drop in V and in % of U0; null with the length. */
  readonly dropV: number | null;
  readonly dropPercent: number | null;
  /** The Upstream drop %, added before the limit applies. */
  readonly upstreamPercent: number;
  /** Own + upstream; null with the length. */
  readonly totalPercent: number | null;
  /** Its limit: 3 % on a lights Circuit, 5 % on the rest. */
  readonly limitPercent: number;
  readonly limitKind: "lights" | "other";
  /** Over its limit (never while unknown). */
  readonly over: boolean;
}

const cache = new WeakMap<Plan, ReadonlyMap<string, VoltageDrop>>();

/** Every Circuit's voltage drop, by Circuit id (cached per Plan). Derived, never saved. */
export function voltageDrops(plan: Plan): ReadonlyMap<string, VoltageDrop> {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const ways = farthestWays(
    plan,
    (cable, routedMm, boardIds) => routedMm + cableSlackMm(cable, boardIds, plan.bomSettings),
    { skipUnrouted: true },
  );
  const loads = circuitLoads(plan);
  const voltageV = ruleNumber(plan, "assessed-load-vs-breaker.voltageV");
  const upstreamPercent = ruleNumber(plan, "upstreamDropPercent");
  const limits = {
    lights: ruleNumber(plan, "voltage-drop.maxDropPercentLighting"),
    other: ruleNumber(plan, "voltage-drop.maxDropPercentOther"),
  };
  const out = new Map<string, VoltageDrop>();
  for (const circuit of [...plan.circuits].sort((a, b) => compareIds(a.id, b.id))) {
    const load = loads.get(circuit.id)!;
    const way = ways.get(circuit.id)!;
    const b = load.phases === 3 ? 1 : 2;
    const resistanceMohmPerM = (COPPER_RESISTIVITY / circuit.crossSectionMm2) * 1000;
    const currentA = load.assessedLoadW / (voltageV * load.phases);
    const lengthMm = way.farthestMm;
    const dropV = lengthMm === null ? null : (b * resistanceMohmPerM * lengthMm * currentA) / 1e6;
    const dropPercent = dropV === null ? null : (100 * dropV) / voltageV;
    const totalPercent = dropPercent === null ? null : dropPercent + upstreamPercent;
    const limitKind = load.feeds === "lights" ? "lights" : "other";
    const limitPercent = limits[limitKind];
    out.set(circuit.id, {
      circuitId: circuit.id,
      b,
      crossSectionMm2: circuit.crossSectionMm2,
      resistanceMohmPerM,
      lengthMm,
      farthestDeviceId: way.farthestDeviceId,
      currentA,
      voltageV,
      dropV,
      dropPercent,
      upstreamPercent,
      totalPercent,
      limitPercent,
      limitKind,
      over: totalPercent !== null && totalPercent > limitPercent,
    });
  }
  cache.set(plan, out);
  return out;
}

/** One Circuit's voltage drop; undefined for no such Circuit. */
export const voltageDrop = (plan: Plan, circuitId: string): VoltageDrop | undefined =>
  voltageDrops(plan).get(circuitId);
