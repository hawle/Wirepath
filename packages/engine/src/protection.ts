import { circuitLoads, loadLimitW, loadRules, type LoadRules } from "./circuit-load.ts";
import { compareIds } from "./ids.ts";
import type { Circuit, CircuitField, Meter, MeterId, Plan } from "./schema.ts";
import { circuitSummary, feedsOneDevice } from "./topology.ts";

/*
 * The protection proposal (PRD #256 stories 50, 53, 54, 56; grilling #231): each Circuit's Meter,
 * MCB, Cross-section and phase. The topology runs it after the split, so every edit keeps it up to
 * date; a Locked field (`Circuit.lockedFields`) is never changed.
 *
 * - Meter: the main Meter, until the user moves the Circuit (which Locks it).
 * - MCB: lights B10 and sockets B16 from their Circuit group (a Circuit the user added keeps its
 *   own). A dedicated appliance gets B16 at least, stepping B16 → B20 → B25 by its assessed load
 *   against A × 230 V × the load margin (per phase on a 3-phase Circuit, so P / 3 is compared);
 *   above B25 no catalog cable fits ("No catalog cable for this load"). The curve comes from the
 *   catalog device (C for the AC unit), B otherwise. Poles follow the Circuit: 3 for a 3-phase device.
 * - Cross-section: the group's; a dedicated Circuit's follows its rating (2.5 mm² up to B16, 4 mm²
 *   for B20 and B25). A Locked Cross-section (a Suggested fix "Use 2.5 mm²") stays.
 * - Phases, per 3-phase Meter: 3-phase Circuits on all three, then Locked phases, then (sticky) the
 *   phases the Circuits already have; the rest go largest assessed load first onto the least-loaded
 *   phase (ties: L1, L2, L3, then Circuit id). Rebalancing (Re-optimize) redoes every unlocked phase.
 *   On a 1-phase Meter every Circuit is on L1.
 */

/** The ratings a dedicated Circuit steps through, with the Cross-section each needs. */
export const DEDICATED_BREAKERS: readonly { readonly ratingA: number; readonly crossSectionMm2: number }[] = [
  { ratingA: 16, crossSectionMm2: 2.5 },
  { ratingA: 20, crossSectionMm2: 4 },
  { ratingA: 25, crossSectionMm2: 4 },
];

/** The largest rating a catalog cable carries (B25 on 4 mm²). */
export const MAX_CATALOG_RATING_A = DEDICATED_BREAKERS.at(-1)!.ratingA;

/** The Cross-section a dedicated Circuit's rating needs: 2.5 mm² up to 16 A, else 4 mm². */
export function dedicatedCrossSection(ratingA: number): number {
  return (DEDICATED_BREAKERS.find((b) => ratingA <= b.ratingA) ?? DEDICATED_BREAKERS.at(-1)!).crossSectionMm2;
}

/** The smallest dedicated rating that carries the load; B25 (the largest) when none does. */
export function dedicatedRating(rules: LoadRules, assessedLoadW: number, phases: 1 | 3): number {
  const fits = DEDICATED_BREAKERS.find((b) => assessedLoadW <= loadLimitW(rules, b.ratingA, phases));
  return (fits ?? DEDICATED_BREAKERS.at(-1)!).ratingA;
}

/** Whether a dedicated Circuit's load is more than any catalog cable carries. */
export function overCatalog(rules: LoadRules, assessedLoadW: number, phases: 1 | 3): boolean {
  return assessedLoadW > loadLimitW(rules, MAX_CATALOG_RATING_A, phases);
}

export const isLocked = (circuit: Circuit, field: CircuitField) => circuit.lockedFields.includes(field);

type Phase = 1 | 2 | 3;

/** The Meter a Circuit is on: its own when Locked and still in the project, else the main Meter. */
function meterOf(plan: Plan, circuit: Circuit): MeterId {
  return isLocked(circuit, "meter") && plan.meters.some((m) => m.id === circuit.meterId)
    ? circuit.meterId
    : "main";
}

/**
 * Add a Circuit's load to a Meter's per-phase sums (one entry on a 1-phase Meter): on its phase,
 * or P / 3 on each phase when it has none (a 3-phase Circuit).
 */
function addToPhases(sums: number[], loadW: number, phase: Phase | undefined): void {
  if (sums.length === 1) sums[0]! += loadW;
  else if (phase === undefined) for (let i = 0; i < 3; i++) sums[i]! += loadW / 3;
  else sums[phase - 1]! += loadW;
}

/**
 * The phases of one Meter's Circuits. `phases` is each Circuit's own (3 for a 3-phase device),
 * `loadW` its assessed load.
 */
function assignPhases(
  meter: Meter,
  circuits: readonly Circuit[],
  phases: ReadonlyMap<string, 1 | 3>,
  loadW: ReadonlyMap<string, number>,
  rebalance: boolean,
): Map<string, Phase | undefined> {
  const result = new Map<string, Phase | undefined>();
  if (meter.phases === 1) {
    for (const c of circuits) result.set(c.id, phases.get(c.id) === 3 ? undefined : 1);
    return result;
  }
  // Sums in id order, so the float totals do not depend on the input order.
  const sums = [0, 0, 0];
  const open: Circuit[] = [];
  for (const c of [...circuits].sort((a, b) => compareIds(a.id, b.id))) {
    const load = loadW.get(c.id) ?? 0;
    if (phases.get(c.id) === 3) {
      result.set(c.id, undefined);
      addToPhases(sums, load, undefined);
    } else if (c.phase !== undefined && (isLocked(c, "phase") || !rebalance)) {
      result.set(c.id, c.phase);
      addToPhases(sums, load, c.phase);
    } else open.push(c);
  }
  open.sort((a, b) => (loadW.get(b.id) ?? 0) - (loadW.get(a.id) ?? 0) || compareIds(a.id, b.id));
  for (const c of open) {
    const i = sums.indexOf(Math.min(...sums));
    sums[i]! += loadW.get(c.id) ?? 0;
    result.set(c.id, (i + 1) as Phase);
  }
  return result;
}

const sameBreaker = (a: Circuit["breaker"], b: Circuit["breaker"]) =>
  a.curve === b.curve && a.ratingA === b.ratingA && a.poles === b.poles;

/**
 * Each Circuit with its proposed Meter, breaker, Cross-section and phase; Locked fields kept.
 * `circuits` carry their devices (the split); `plan` is the Plan they are proposed for. An
 * unchanged Circuit is returned as it is. `rebalance` redoes the unlocked phases of every Meter
 * (true, Re-optimize) or of one ("Rebalance phases").
 */
export function proposeProtection(
  plan: Plan,
  circuits: readonly Circuit[],
  { rebalance = false }: { rebalance?: boolean | MeterId } = {},
): Circuit[] {
  const proposed: Plan = { ...plan, circuits: [...circuits] };
  const rules = loadRules(plan);
  const loads = circuitLoads(proposed);
  const phases = new Map<string, 1 | 3>();
  const loadW = new Map<string, number>();
  const sized = circuits.map((circuit): Circuit => {
    const summary = circuitSummary(proposed, circuit.id)!;
    const assessed = loads.get(circuit.id)?.assessedLoadW ?? 0;
    phases.set(circuit.id, summary.phases);
    loadW.set(circuit.id, assessed);
    const group = plan.circuitGroups.find((g) => g.id === circuit.groupId);
    const locked = isLocked(circuit, "breaker");
    let { curve, ratingA } = circuit.breaker;
    let crossSectionMm2 = circuit.crossSectionMm2;
    if (group !== undefined) {
      if (!locked && circuit.user !== true) ({ curve, ratingA } = group.breaker);
      crossSectionMm2 = group.crossSectionMm2;
    } else if (feedsOneDevice(summary.feeds)) {
      if (!locked) {
        ratingA = dedicatedRating(rules, assessed, summary.phases);
        const device = plan.devices.find((d) => d.id === circuit.deviceIds[0]);
        curve = plan.catalog.deviceTypes.find((t) => t.id === device?.type)?.breakerCurve ?? "B";
      }
      crossSectionMm2 = dedicatedCrossSection(ratingA);
    }
    if (isLocked(circuit, "crossSection")) crossSectionMm2 = circuit.crossSectionMm2;
    const breaker = { curve, ratingA, poles: summary.phases };
    const meterId = meterOf(plan, circuit);
    if (
      sameBreaker(breaker, circuit.breaker) &&
      crossSectionMm2 === circuit.crossSectionMm2 &&
      meterId === circuit.meterId
    )
      return circuit;
    return { ...circuit, meterId, breaker, crossSectionMm2 };
  });
  const phaseOf = new Map<string, Phase | undefined>();
  for (const meter of plan.meters) {
    const on = sized.filter((c) => c.meterId === meter.id);
    const again = rebalance === true || rebalance === meter.id;
    for (const [id, phase] of assignPhases(meter, on, phases, loadW, again)) phaseOf.set(id, phase);
  }
  return sized.map((circuit) => {
    const phase = phaseOf.get(circuit.id);
    if (phase === circuit.phase) return circuit;
    const { phase: _old, ...rest } = circuit;
    return phase === undefined ? rest : { ...rest, phase };
  });
}

/** One Meter's load per phase, against its main fuse. */
export interface MeterLoad {
  readonly meterId: MeterId;
  readonly phases: 1 | 3;
  readonly mainFuseA: number;
  /** Its Circuits, in id order. */
  readonly circuitIds: readonly string[];
  /** Assessed load per phase (one entry on a 1-phase Meter): a 3-phase Circuit adds P / 3 to each. */
  readonly phaseLoadW: readonly number[];
  /** The current per phase: load / V. */
  readonly phaseCurrentA: readonly number[];
}

const meterCache = new WeakMap<Plan, ReadonlyMap<MeterId, MeterLoad>>();

/** Every Meter's load per phase, in the Plan's Meter order. Derived, never saved; cached per Plan. */
export function meterLoads(plan: Plan): ReadonlyMap<MeterId, MeterLoad> {
  const known = meterCache.get(plan);
  if (known !== undefined) return known;
  const loads = circuitLoads(plan);
  const { voltageV } = loadRules(plan);
  const result = new Map<MeterId, MeterLoad>();
  for (const meter of plan.meters) {
    const circuits = plan.circuits
      .filter((c) => c.meterId === meter.id)
      .sort((a, b) => compareIds(a.id, b.id));
    const sums = meter.phases === 3 ? [0, 0, 0] : [0];
    for (const c of circuits) {
      const load = loads.get(c.id);
      if (load === undefined) continue;
      addToPhases(sums, load.assessedLoadW, load.phases === 3 ? undefined : c.phase);
    }
    result.set(meter.id, {
      meterId: meter.id,
      phases: meter.phases,
      mainFuseA: meter.mainFuseA,
      circuitIds: circuits.map((c) => c.id),
      phaseLoadW: sums,
      phaseCurrentA: sums.map((w) => w / voltageV),
    });
  }
  meterCache.set(plan, result);
  return result;
}

/**
 * A Meter's load per phase as "Rebalance phases" would leave it: its unlocked 1-phase Circuits
 * placed again, largest load first, onto the least-loaded phase (the proposal's own placement).
 * For the rule checks, which offer the fix only when it clears the Warning.
 */
export function rebalancedPhaseLoads(plan: Plan, meterId: MeterId): readonly number[] {
  const meter = plan.meters.find((m) => m.id === meterId);
  if (meter === undefined) return [];
  const loads = circuitLoads(plan);
  const on = plan.circuits.filter((c) => c.meterId === meterId);
  const phases = new Map(on.map((c) => [c.id, loads.get(c.id)?.phases ?? 1]));
  const loadW = new Map(on.map((c) => [c.id, loads.get(c.id)?.assessedLoadW ?? 0]));
  const assigned = assignPhases(meter, on, phases, loadW, true);
  const sums = meter.phases === 3 ? [0, 0, 0] : [0];
  for (const c of [...on].sort((a, b) => compareIds(a.id, b.id))) {
    addToPhases(sums, loadW.get(c.id)!, assigned.get(c.id));
  }
  return sums;
}
