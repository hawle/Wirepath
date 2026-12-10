import { compareIds } from "./ids.ts";
import { ruleNumber } from "./rule-numbers.ts";
import type { Plan } from "./schema.ts";
import { circuitSummary, type CircuitFeeds } from "./topology.ts";

/*
 * The load model (PRD #256 story 42, spec "Load model"): what each device adds to its Circuit, and a
 * Circuit's assessed load against its limits. Splitting (splitting.ts) fills Circuits by it; the
 * breaker check, phase balance, the main fuse check and voltage drop read the same sums from
 * `circuitLoads`.
 *
 * - Assessed load = Continuous loads + Diversity factor × the other devices' Design loads; the
 *   factor is the Circuit's kind's (sockets 0.5, lights 1, dedicated and direct 1).
 * - A Socket's Design load counts once whatever its gangs; its Outlets are its gangs. Only Sockets
 *   have Outlets; lights and appliances count by load only.
 * - Limits: a sockets Circuit holds at most the Outlet limit (6); any Circuit at most
 *   A × 230 V × the load margin (0.8), three times that for a 3-phase Circuit.
 */

type Device = Plan["devices"][number];

/** What one device adds to its Circuit. */
/** Watts as kW with one decimal, for Warning params: 2900 → "2.9". */
export const kW = (w: number): string => (w / 1000).toFixed(1);

export interface DeviceLoad {
  readonly designLoadW: number;
  readonly continuous: boolean;
  readonly outlets: number;
}

const NO_LOAD: DeviceLoad = { designLoadW: 0, continuous: false, outlets: 0 };

/** A device's Design load, Continuous flag and Outlets, its overrides over its catalog type's. */
export function deviceLoad(plan: Plan, device: Device): DeviceLoad {
  const type = plan.catalog.deviceTypes.find((t) => t.id === device.type);
  if (type === undefined || type.kind === "board") return NO_LOAD;
  return {
    designLoadW: device.designLoadW ?? type.designLoadW,
    continuous: device.continuous ?? type.continuous,
    outlets: type.kind === "socket" ? (device.gangs ?? type.gangs) : 0,
  };
}

/** The project's load numbers (Project settings → Rules). */
export interface LoadRules {
  /** The Diversity factor of each kind of Circuit. */
  readonly diversity: Readonly<Record<CircuitFeeds, number>>;
  /** The most Outlets on one sockets Circuit. */
  readonly maxOutlets: number;
  readonly voltageV: number;
  /** The share of A × V a Circuit may carry (0.8). */
  readonly loadMargin: number;
}

export function loadRules(plan: Plan): LoadRules {
  const dedicated = ruleNumber(plan, "diversityDedicated");
  return {
    diversity: {
      sockets: ruleNumber(plan, "diversitySockets"),
      lights: ruleNumber(plan, "diversityLights"),
      dedicated,
      direct: dedicated,
    },
    maxOutlets: ruleNumber(plan, "outlets-per-circuit.maxOutletsGeneral"),
    voltageV: ruleNumber(plan, "assessed-load-vs-breaker.voltageV"),
    loadMargin: ruleNumber(plan, "assessed-load-vs-breaker.loadFactor"),
  };
}

/** The sums of a set of device loads at a Diversity factor. */
export interface LoadSum {
  readonly designLoadW: number;
  readonly continuousW: number;
  readonly assessedLoadW: number;
  readonly outlets: number;
}

export function sumLoads(loads: readonly DeviceLoad[], factor: number): LoadSum {
  let designLoadW = 0;
  let continuousW = 0;
  let outlets = 0;
  for (const load of loads) {
    designLoadW += load.designLoadW;
    if (load.continuous) continuousW += load.designLoadW;
    outlets += load.outlets;
  }
  return {
    designLoadW,
    continuousW,
    assessedLoadW: continuousW + factor * (designLoadW - continuousW),
    outlets,
  };
}

/** The most a Circuit with this breaker may carry: A × V × the load margin, per phase. */
export const loadLimitW = (rules: LoadRules, ratingA: number, phases: 1 | 3): number =>
  ratingA * rules.voltageV * rules.loadMargin * phases;

/** A Circuit's load against its limits: the seam the breaker check, phases and voltage drop read. */
export interface CircuitLoad extends LoadSum {
  readonly circuitId: string;
  readonly feeds: CircuitFeeds;
  readonly phases: 1 | 3;
  /** A × V × the load margin (× 3 on a 3-phase Circuit), from the Circuit's breaker. */
  readonly limitW: number;
  /** The Outlet limit, for a sockets Circuit only. */
  readonly maxOutlets: number | null;
  readonly overLoad: boolean;
  readonly overOutlets: boolean;
}

const cache = new WeakMap<Plan, ReadonlyMap<string, CircuitLoad>>();

/** Every Circuit's load, by Circuit id in id order. Derived, never saved; cached per Plan. */
export function circuitLoads(plan: Plan): ReadonlyMap<string, CircuitLoad> {
  const known = cache.get(plan);
  if (known !== undefined) return known;
  const rules = loadRules(plan);
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const loads = new Map<string, CircuitLoad>();
  for (const circuit of [...plan.circuits].sort((a, b) => compareIds(a.id, b.id))) {
    const summary = circuitSummary(plan, circuit.id)!;
    const sum = sumLoads(
      circuit.deviceIds.flatMap((id) => {
        const device = devices.get(id);
        return device === undefined ? [] : [deviceLoad(plan, device)];
      }),
      rules.diversity[summary.feeds],
    );
    const limitW = loadLimitW(rules, circuit.breaker.ratingA, summary.phases);
    const maxOutlets = summary.feeds === "sockets" ? rules.maxOutlets : null;
    loads.set(circuit.id, {
      circuitId: circuit.id,
      feeds: summary.feeds,
      phases: summary.phases,
      ...sum,
      limitW,
      maxOutlets,
      overLoad: sum.assessedLoadW > limitW,
      overOutlets: maxOutlets !== null && sum.outlets > maxOutlets,
    });
  }
  cache.set(plan, loads);
  return loads;
}

/** One Circuit's load; undefined for no such Circuit. */
export const circuitLoad = (plan: Plan, circuitId: string): CircuitLoad | undefined =>
  circuitLoads(plan).get(circuitId);
