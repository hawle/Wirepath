import { defaultRuleSet } from "./defaults.ts";
import type { Plan, RuleSet } from "./schema.ts";

type Rule = RuleSet["rules"][number];

/*
 * Rule numbers (PRD #256 story 68): every number of the project's rule set, read through the
 * project's overrides. The rule set copied into the project holds the defaults; `ruleSet.overrides`
 * holds the user's own values apart from them, so Project settings → Rules can show a default in
 * grey and an override with a dot and a Reset.
 *
 * A key is a shared parameter's name (`diversitySockets`) or `<rule id>.<param>`
 * (`outlets-per-circuit.maxOutletsGeneral`).
 */

/** The range a rule number may take; a number not listed takes any value from 0 up. */
interface Range {
  readonly min: number;
  /** Whether `min` itself is out of range. */
  readonly above?: boolean;
  readonly max?: number;
  readonly integer?: boolean;
}

const FACTOR: Range = { min: 0, max: 1 };
const RANGES: Readonly<Record<string, Range>> = {
  diversitySockets: FACTOR,
  diversityLights: FACTOR,
  diversityDedicated: FACTOR,
  "outlets-per-circuit.maxOutletsGeneral": { min: 1, integer: true },
  "assessed-load-vs-breaker.loadFactor": { min: 0, above: true, max: 1 },
  "assessed-load-vs-breaker.voltageV": { min: 0, above: true },
  maxCircuitsPerRcd: { min: 1, integer: true },
  rcdRatingA: { min: 0, above: true },
  upstreamDropPercent: { min: 0, max: 100 },
  "voltage-drop.maxDropPercentLighting": { min: 0, above: true, max: 100 },
  "voltage-drop.maxDropPercentOther": { min: 0, above: true, max: 100 },
  "breaker-vs-cross-section.minCrossSectionMm2ForB10": { min: 0, above: true },
  "breaker-vs-cross-section.minCrossSectionMm2ForB16": { min: 0, above: true },
  "breaker-vs-cross-section.minCrossSectionMm2ForB20": { min: 0, above: true },
  "breaker-vs-cross-section.minCrossSectionMm2ForB25": { min: 0, above: true },
  "phase-balance.maxImbalanceKva": { min: 0, above: true },
};

/** The rule set's own number for a key, or undefined when it has none. */
function ruleSetNumber(ruleSet: RuleSet, key: string): number | undefined {
  const dot = key.indexOf(".");
  if (dot < 0) return ruleSet.parameters[key];
  const rule = ruleSet.rules.find((r) => r.id === key.slice(0, dot));
  const value = rule?.params[key.slice(dot + 1)];
  return typeof value === "number" ? value : undefined;
}

const DEFAULTS = defaultRuleSet();

/**
 * A rule number's default: the project's rule set's value, else the built-in rule set's (for a
 * project whose copy predates the number). Undefined for no such number.
 */
export function ruleNumberDefault(plan: Plan, key: string): number | undefined {
  return ruleSetNumber(plan.ruleSet, key) ?? ruleSetNumber(DEFAULTS, key);
}

/** A rule number as the project uses it: its override, else its default. Throws for no such number. */
export function ruleNumber(plan: Plan, key: string): number {
  const value = plan.ruleSet.overrides[key] ?? ruleNumberDefault(plan, key);
  if (value === undefined) throw new Error(`unknown rule number: ${key}`);
  return value;
}

/** Whether the project overrides a rule number. */
export const ruleNumberOverridden = (plan: Plan, key: string): boolean => key in plan.ruleSet.overrides;

/** Why a value is out of a rule number's range, or null when it is in range. */
export function ruleNumberProblem(key: string, value: number): string | null {
  const range = RANGES[key] ?? { min: 0 };
  if (!Number.isFinite(value)) return "is not a number";
  if (range.integer === true && !Number.isInteger(value)) return "must be a whole number";
  if (range.above === true ? value <= range.min : value < range.min)
    return `must be ${range.above === true ? "above" : "at least"} ${range.min}`;
  if (range.max !== undefined && value > range.max) return `must be at most ${range.max}`;
  return null;
}

/** A rule of the project's rule set, else the built-in one's (a project whose copy predates it). */
export function ruleOf(plan: Plan, ruleId: string): Rule | undefined {
  return plan.ruleSet.rules.find((r) => r.id === ruleId) ?? DEFAULTS.rules.find((r) => r.id === ruleId);
}

/**
 * Whether a rule is Unverified for this project (PRD #256 story 69): its source is not checked
 * (`verify`) and the project has not confirmed it (`ruleSet.confirmed`).
 */
export function ruleUnverified(plan: Plan, ruleId: string): boolean {
  return ruleOf(plan, ruleId)?.verify === true && !plan.ruleSet.confirmed.includes(ruleId);
}

/** The `verify` rules, in rule set order: the ones Project settings → Rules lists with Confirm. */
export function verifyRules(plan: Plan): Rule[] {
  const ids = new Set(plan.ruleSet.rules.map((r) => r.id));
  return [...plan.ruleSet.rules, ...DEFAULTS.rules.filter((r) => !ids.has(r.id))].filter((r) => r.verify);
}
