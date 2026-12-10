import { circuitLoads, loadRules } from "../circuit-load.ts";
import type { Warning, WarningFix } from "../derived.ts";
import { meterLoads, overCatalog, rebalancedPhaseLoads } from "../protection.ts";
import { boardProtection, leastFullRcdGroup, nextRcdName, rcdClash, rcdRules } from "../rcd-groups.ts";
import { ruleNumber, ruleOf } from "../rule-numbers.ts";
import type { Circuit, MeterId, Plan } from "../schema.ts";
import { circuitSummary } from "../topology.ts";
import { voltageDrops } from "../voltage-drop.ts";
import {
  addToRcdFix,
  rebalancePhasesFix,
  reproposeRcdGroupsFix,
  setIpFix,
  splitCircuitFix,
  useBreakerFix,
  useCrossSectionFix,
  useRcboFix,
} from "../warning-fixes.ts";

/*
 * The spec's rule checks on Circuits, Meters, RCDs and devices (PRD #256 stories 60–63, grilling
 * #232), each a pure function of the Plan with a stable Warning `ruleId`. They read the cached
 * derived numbers (load model, voltage drop, Meter loads, board protection), so `derive` adds no
 * heavy work per edit. Every rule-breaking choice the user made is kept; the Warning offers at most
 * two Suggested fixes (warning-fixes.ts). Safety Warnings (`severity: "error"`): breaker too big
 * for the cable, missing 30 mA, main fuse exceeded, IP rating too low. Meter Warnings list the
 * Meter's id first in `objectIds` (the board strip shows them as board notes); RCD Warnings then
 * name the RCD group.
 */

const kW = (w: number) => (w / 1000).toFixed(1);
const round = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals;

/** A Meter's name in an English message: "main", "Night", "H-tariff", "Other". */
const METER_NAME: Readonly<Record<MeterId, string>> = {
  main: "main",
  night: "Night",
  "h-tariff": "H-tariff",
  other: "Other",
};

/** The Cross-sections a Circuit may take: the catalog's Sheathed cable sizes, smallest first. */
export function cableCrossSections(plan: Plan): number[] {
  return [
    ...new Set(plan.catalog.cableTypes.filter((t) => t.kind === "sheathed").map((t) => t.crossSectionMm2)),
  ].sort((a, b) => a - b);
}

/* ---------- Breaker vs Cross-section ---------- */

const BREAKER_PARAM = /^minCrossSectionMm2ForB(\d+)$/;

/**
 * The breaker ratings the plan's breaker vs Cross-section rule names a minimum Cross-section for
 * (its `minCrossSectionMm2ForB<n>` numbers), ascending: the MCBs the app offers (ADR-0003).
 */
export function breakerRatings(plan: Plan): number[] {
  const rule = plan.ruleSet.rules.find((r) => r.id === "breaker-vs-cross-section");
  return Object.keys(rule?.params ?? {})
    .flatMap((key) => {
      const match = BREAKER_PARAM.exec(key);
      return match === null ? [] : [Number(match[1])];
    })
    .sort((a, b) => a - b);
}

/**
 * The smallest Cross-section a breaker rating may protect: the minimum of the first listed rating
 * at or above it; above the largest listed rating no catalog cable fits (Infinity).
 */
export function minCrossSection(plan: Plan, ratingA: number): number {
  const step = breakerRatings(plan).find((r) => ratingA <= r);
  if (step === undefined) return Infinity;
  return ruleNumber(plan, `breaker-vs-cross-section.minCrossSectionMm2ForB${step}`);
}

/**
 * A breaker too big for its Circuit's Cross-section (red). Fixes: the largest listed rating the
 * Cross-section allows ("Use B10"), then the smallest catalog Cross-section the breaker needs
 * ("Use 2.5 mm²").
 */
export function breakerVsCrossSection(plan: Plan): Warning[] {
  const sizes = cableCrossSections(plan);
  return plan.circuits.flatMap((circuit): Warning[] => {
    const { ratingA, curve } = circuit.breaker;
    const needed = minCrossSection(plan, ratingA);
    if (circuit.crossSectionMm2 >= needed) return [];
    const fixes: WarningFix[] = [];
    const rating = breakerRatings(plan)
      .reverse()
      .find((r) => r < ratingA && minCrossSection(plan, r) <= circuit.crossSectionMm2);
    if (rating !== undefined) fixes.push(useBreakerFix(circuit.id, circuit.breaker, rating));
    const size = sizes.find((s) => s >= needed);
    if (size !== undefined) fixes.push(useCrossSectionFix(circuit.id, size));
    return [
      {
        ruleId: "breaker-vs-cross-section",
        severity: "error",
        objectIds: [circuit.id],
        params: {
          circuit: circuit.label,
          breaker: `${curve}${ratingA}`,
          crossSectionMm2: circuit.crossSectionMm2,
          minMm2: Number.isFinite(needed) ? needed : 0,
        },
        message: `Breaker too big for the cable: ${circuit.label} has ${curve}${ratingA} on ${circuit.crossSectionMm2} mm²`,
        ...(fixes.length > 0 ? { suggestedFix: fixes } : {}),
      },
    ];
  });
}

/* ---------- Voltage drop ---------- */

/** A routed Circuit whose drop (own + upstream) is over its limit. Fix: the next catalog Cross-section up. */
export function voltageDropOver(plan: Plan): Warning[] {
  const drops = voltageDrops(plan);
  const sizes = cableCrossSections(plan);
  return plan.circuits.flatMap((circuit): Warning[] => {
    const drop = drops.get(circuit.id);
    if (drop === undefined || !drop.over || drop.totalPercent === null) return [];
    const next = sizes.find((s) => s > circuit.crossSectionMm2);
    const total = round(drop.totalPercent, 2);
    return [
      {
        ruleId: "voltage-drop",
        severity: "warning",
        objectIds: [circuit.id],
        params: { circuit: circuit.label, dropPercent: total, limitPercent: drop.limitPercent },
        message: `Voltage drop on ${circuit.label}: ${total} %, over its ${drop.limitPercent} % limit`,
        ...(next === undefined ? {} : { suggestedFix: [useCrossSectionFix(circuit.id, next)] }),
      },
    ];
  });
}

/* ---------- Assessed load and Outlets ---------- */

/** "Split circuit", when the Circuit has devices or an order the fix can free (else it has no effect). */
function splitFixes(circuit: Circuit): WarningFix[] | undefined {
  const splittable =
    circuit.deviceIds.length >= 2 &&
    (circuit.lockedDeviceIds.length > 0 || circuit.lockedOrder !== undefined);
  return splittable ? [splitCircuitFix(circuit.id)] : undefined;
}

/**
 * A Circuit whose assessed load is over A × 230 V × the load margin, dedicated Circuits included
 * (a Locked breaker too small for its appliance). A Circuit with a Locked order raises "Locked
 * order over its limit" instead, and a load no catalog cable carries "No catalog cable".
 */
export function assessedLoadVsBreaker(plan: Plan): Warning[] {
  const loads = circuitLoads(plan);
  const rules = loadRules(plan);
  return plan.circuits.flatMap((circuit): Warning[] => {
    const load = loads.get(circuit.id);
    if (load === undefined || !load.overLoad || circuit.lockedOrder !== undefined) return [];
    const dedicated = load.feeds === "dedicated" || load.feeds === "direct";
    if (dedicated && overCatalog(rules, load.assessedLoadW, load.phases)) return [];
    const fixes = splitFixes(circuit);
    return [
      {
        ruleId: "assessed-load-vs-breaker",
        severity: "warning",
        objectIds: [circuit.id],
        params: {
          circuit: circuit.label,
          loadW: Math.round(load.assessedLoadW),
          limitW: Math.round(load.limitW),
          breaker: `${circuit.breaker.curve}${circuit.breaker.ratingA}`,
        },
        message: `Load over the breaker: ${circuit.label} has ${kW(load.assessedLoadW)} kW, ${circuit.breaker.curve}${circuit.breaker.ratingA} carries ${kW(load.limitW)} kW`,
        ...(fixes === undefined ? {} : { suggestedFix: fixes }),
      },
    ];
  });
}

/** A socket Circuit with more Outlets than the limit (6; a 2-gang Socket counts 2). */
export function outletsPerCircuit(plan: Plan): Warning[] {
  const loads = circuitLoads(plan);
  return plan.circuits.flatMap((circuit): Warning[] => {
    const load = loads.get(circuit.id);
    if (load === undefined || !load.overOutlets || circuit.lockedOrder !== undefined) return [];
    const fixes = splitFixes(circuit);
    return [
      {
        ruleId: "outlets-per-circuit",
        severity: "warning",
        objectIds: [circuit.id],
        params: { circuit: circuit.label, outlets: load.outlets, maxOutlets: load.maxOutlets ?? 0 },
        message: `Too many Outlets: ${circuit.label} has ${load.outlets} (max ${load.maxOutlets})`,
        ...(fixes === undefined ? {} : { suggestedFix: fixes }),
      },
    ];
  });
}

/* ---------- Phase balance and main fuse ---------- */

/** The biggest difference between two phases' loads, in W (0 on a 1-phase Meter). */
const imbalanceW = (phaseLoadW: readonly number[]) =>
  phaseLoadW.length < 2 ? 0 : Math.max(...phaseLoadW) - Math.min(...phaseLoadW);

/**
 * Two phases of one 3-phase Meter differ by more than the imbalance limit (4.6 kVA, `verify`).
 * Fix "Rebalance phases" when placing the unlocked phases again brings it within the limit (none
 * when the Locked phases alone break it).
 */
export function phaseImbalance(plan: Plan): Warning[] {
  const limitW = ruleNumber(plan, "phase-balance.maxImbalanceKva") * 1000;
  return [...meterLoads(plan).values()].flatMap((meter): Warning[] => {
    const diff = imbalanceW(meter.phaseLoadW);
    if (meter.phases !== 3 || diff <= limitW) return [];
    const fixable = imbalanceW(rebalancedPhaseLoads(plan, meter.meterId)) <= limitW;
    return [
      {
        ruleId: "phase-imbalance",
        severity: "warning",
        objectIds: [meter.meterId],
        params: { meter: meter.meterId, diffKva: round(diff / 1000, 1), limitKva: limitW / 1000 },
        message: `Phases of the ${METER_NAME[meter.meterId]} Meter differ by ${kW(diff)} kVA (max ${limitW / 1000} kVA)`,
        ...(fixable ? { suggestedFix: [rebalancePhasesFix(meter.meterId)] } : {}),
      },
    ];
  });
}

/**
 * A phase of a Meter carries more than its main fuse (red), one Warning per Meter naming its
 * worst phase. Fix "Rebalance phases" when the rebalanced phases all fit.
 */
export function mainFuseExceeded(plan: Plan): Warning[] {
  const { voltageV } = loadRules(plan);
  return [...meterLoads(plan).values()].flatMap((meter): Warning[] => {
    const worst = meter.phaseCurrentA.reduce((best, a, i) => (a > meter.phaseCurrentA[best]! ? i : best), 0);
    const currentA = meter.phaseCurrentA[worst] ?? 0;
    if (currentA <= meter.mainFuseA) return [];
    const fixable = rebalancedPhaseLoads(plan, meter.meterId).every((w) => w / voltageV <= meter.mainFuseA);
    const phase = meter.phases === 3 ? `L${worst + 1}` : "";
    return [
      {
        ruleId: "main-fuse-exceeded",
        severity: "error",
        objectIds: [meter.meterId],
        params: { meter: meter.meterId, phase, currentA: round(currentA, 1), fuseA: meter.mainFuseA },
        message: `Main fuse exceeded: the ${METER_NAME[meter.meterId]} Meter's ${phase === "" ? "phase" : phase} carries ${round(currentA, 1)} A on ${meter.mainFuseA} A`,
        ...(fixable ? { suggestedFix: [rebalancePhasesFix(meter.meterId)] } : {}),
      },
    ];
  });
}

/* ---------- 30 mA RCD ---------- */

/**
 * Whether a Circuit needs a 30 mA RCD (MSZ HD 60364-4-41 411.3.3/411.3.4, `verify`): sockets up
 * to 32 A, lights, and every Circuit with a device in a bathroom.
 */
function needs30mA(plan: Plan, circuit: Circuit): boolean {
  const feeds = circuitSummary(plan, circuit.id)?.feeds;
  if (feeds === "lights") return true;
  if (feeds === "sockets" && circuit.breaker.ratingA <= ruleNumber(plan, "rcd-30ma.maxSocketCircuitRatingA"))
    return true;
  return circuit.deviceIds.some((id) => {
    const spaceId = plan.devices.find((d) => d.id === id)?.spaceId;
    return plan.spaces.find((s) => s.id === spaceId)?.roomType === "bathroom";
  });
}

/** "Add to RCD n" (the least-full allowed group, else a new RCD), then "Use RCBO" with RCBO per circuit on. */
function rcdFixes(plan: Plan, circuitId: string): WarningFix[] {
  const add = addToRcdFix(circuitId, leastFullRcdGroup(plan, circuitId) ?? { newName: nextRcdName(plan) });
  return rcdRules(plan).rcboPerCircuit ? [add, useRcboFix(circuitId)] : [add];
}

/** A Circuit that needs 30 mA protection set to No RCD (red). */
export function missing30mA(plan: Plan): Warning[] {
  return plan.circuits.flatMap((circuit): Warning[] => {
    if (circuit.rcd !== "none" || !needs30mA(plan, circuit)) return [];
    return [
      {
        ruleId: "rcd-30ma",
        severity: "error",
        objectIds: [circuit.id],
        params: { circuit: circuit.label },
        message: `No 30 mA RCD: ${circuit.label} needs one`,
        suggestedFix: rcdFixes(plan, circuit.id),
      },
    ];
  });
}

/** A Meter with Circuits none of which has 30 mA protection (no RCD group, no RCBO). */
export function meterWithoutRcd(plan: Plan): Warning[] {
  return boardProtection(plan).flatMap((board): Warning[] => {
    const protectedCount = board.rcds.reduce((n, r) => n + r.circuitIds.length, 0) + board.rcbo.length;
    if (board.circuitIds.length === 0 || protectedCount > 0) return [];
    const first = board.noRcd[0];
    return [
      {
        ruleId: "meter-without-rcd",
        severity: "warning",
        objectIds: [board.meter.id, ...board.noRcd],
        params: { meter: board.meter.id },
        message: `The ${METER_NAME[board.meter.id]} Meter has no RCD`,
        ...(first === undefined ? {} : { suggestedFix: rcdFixes(plan, first) }),
      },
    ];
  });
}

/* ---------- The RCD groups ---------- */

/**
 * The three amber RCD Warnings, each with "Re-propose RCD groups": the main Meter's Circuits under
 * only 1 RCD, an RCD with more Circuits than the limit, and lights and sockets of the same rooms
 * under one RCD. The proposal never makes them; Locked 30 mA choices can.
 */
export function rcdGroupWarnings(plan: Plan): Warning[] {
  if (rcdRules(plan).rcboPerCircuit) return [];
  const { maxCircuits } = rcdRules(plan);
  const byId = new Map(plan.circuits.map((c) => [c.id, c]));
  return boardProtection(plan).flatMap((board): Warning[] => {
    const meterId = board.meter.id;
    const warnings: Warning[] = [];
    const used = board.rcds.filter((r) => r.circuitIds.length > 0);
    const onGroups = used.reduce((n, r) => n + r.circuitIds.length, 0);
    if (meterId === "main" && onGroups >= 2 && used.length === 1)
      warnings.push({
        ruleId: "rcd-only-one",
        severity: "warning",
        objectIds: [meterId, used[0]!.group.id],
        params: { rcd: used[0]!.group.name },
        message: "Only 1 RCD on the main Meter",
        suggestedFix: [reproposeRcdGroupsFix()],
      });
    for (const rcd of board.rcds) {
      const name = rcd.group.name;
      if (rcd.circuitIds.length > maxCircuits)
        warnings.push({
          ruleId: "rcd-too-many",
          severity: "warning",
          objectIds: [meterId, rcd.group.id],
          params: { rcd: name, count: rcd.circuitIds.length, max: maxCircuits },
          message: `${name} has ${rcd.circuitIds.length} Circuits (max ${maxCircuits})`,
          suggestedFix: [reproposeRcdGroupsFix()],
        });
      const circuits = rcd.circuitIds.map((id) => byId.get(id)!);
      const clashing = circuits.filter((a) => circuits.some((b) => rcdClash(plan, a, b)));
      if (clashing.length > 0)
        warnings.push({
          ruleId: "rcd-lights-sockets-share",
          severity: "warning",
          objectIds: [meterId, rcd.group.id, ...clashing.map((c) => c.id)],
          params: { rcd: name },
          message: `Lights and sockets of the same rooms share ${name}`,
          suggestedFix: [reproposeRcdGroupsFix()],
        });
    }
    return warnings;
  });
}

/* ---------- IP rating by room type ---------- */

/**
 * A device below the IP rating its room type needs (red): IP44 in the rule's list of room types
 * (bathroom, utility, laundry, garage, workshop, shed, outdoor; fixed in v1), applied to the house
 * as drawn. Fix "Set IP44", the device's IP override.
 */
export function ipRatingByRoomType(plan: Plan): Warning[] {
  const rule = ruleOf(plan, "ip-rating-by-room-type");
  const list = rule?.params.ip44RoomTypes;
  const wet = rule?.params.ipWet;
  if (!Array.isArray(list) || typeof wet !== "number") return [];
  const roomTypes = new Set(list);
  const types = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const spaces = new Map(plan.spaces.map((s) => [s.id, s]));
  return plan.devices.flatMap((device): Warning[] => {
    const type = types.get(device.type);
    const space = spaces.get(device.spaceId);
    if (type === undefined || space === undefined || !roomTypes.has(space.roomType)) return [];
    const ip = device.ipRating ?? type.ipRating;
    if (ip >= wet) return [];
    return [
      {
        ruleId: "ip-rating-by-room-type",
        severity: "error",
        objectIds: [device.id],
        params: { device: type.name, room: space.name, roomType: space.roomType, ip, needed: wet },
        message: `IP rating too low: ${type.name} in ${space.name} is IP${ip}, needs IP${wet}`,
        suggestedFix: [setIpFix(device.id, wet)],
      },
    ];
  });
}
