import { defaultRuleSet } from "./defaults.ts";
import { SCHEMA_VERSION, type Plan } from "./schema.ts";
import { validatePlan } from "./serialize.ts";
import { v1ToV2 } from "./migrate-v1.ts";

/** A pure step on raw JSON: a plan at schema version N in, the same plan at version N + 1 out. */
type Migration = (plan: any) => unknown;

/** Migrations by the version they start from: `{ 1: v1ToV2 }` upgrades a v1 plan to v2. */
type Migrations = Readonly<Record<number, Migration>>;

/**
 * Every migration Wirepath ships.
 * To change the schema: bump SCHEMA_VERSION to N + 1 and add `N: (plan) => ...` here.
 */
const MIGRATIONS: Migrations = {
  1: v1ToV2,
  // v3 only adds the optional Underlay.alignmentPoint, so nothing is converted.
  2: (plan) => ({ ...plan, schemaVersion: 3 }),
};

/** The file is from a newer Wirepath than this one. */
export class PlanVersionError extends Error {
  readonly fileVersion: number;
  readonly supportedVersion: number;
  constructor(fileVersion: number, supportedVersion: number) {
    super(
      `plan is schema version ${fileVersion}, but this Wirepath supports up to version ${supportedVersion}`,
    );
    this.name = "PlanVersionError";
    this.fileVersion = fileVersion;
    this.supportedVersion = supportedVersion;
  }
}

/** The integer schemaVersion of raw plan JSON, or undefined when missing or malformed (left for validation). */
function readVersion(json: unknown): number | undefined {
  const version = (json as { schemaVersion?: unknown } | null)?.schemaVersion;
  return typeof version === "number" && Number.isInteger(version) ? version : undefined;
}

/**
 * Run the chain of migrations on raw plan JSON, in memory. Returns the JSON unchanged when it is
 * already current; throws PlanVersionError when it is newer than supported.
 */
export function migrateJson(json: unknown): unknown {
  const version = readVersion(json);
  if (version === undefined) return json;
  if (version > SCHEMA_VERSION) throw new PlanVersionError(version, SCHEMA_VERSION);
  let current = json;
  for (let v = version; v < SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (step === undefined) throw new Error(`no migration from schema version ${v} to ${v + 1}`);
    current = step(current);
  }
  return current;
}

/**
 * Raw plan JSON of any supported schema version to a validated current Plan. `upgraded` is true
 * when the JSON was from an older version.
 */
export function parseAnyPlan(json: unknown): { plan: Plan; upgraded: boolean } {
  const version = readVersion(json);
  const plan = withFullRuleSet(validatePlan(migrateJson(json)));
  return { plan, upgraded: version !== undefined && version < SCHEMA_VERSION };
}

/**
 * The project's rule set is its own copy (ADR-0003), and the checks read only that copy. A copy
 * made before a rule, a rule number or a parameter existed gets it from the built-in rule set
 * once, here on open; from the next save the project holds it like the rest. What the copy has
 * is never changed. The same plan back when nothing is missing.
 */
export function withFullRuleSet(plan: Plan): Plan {
  const builtIn = defaultRuleSet();
  const own = plan.ruleSet;
  const parameters = { ...builtIn.parameters, ...own.parameters };
  let missing = Object.keys(parameters).length !== Object.keys(own.parameters).length;
  const rules = own.rules.map((rule) => {
    const params = { ...builtIn.rules.find((r) => r.id === rule.id)?.params, ...rule.params };
    if (Object.keys(params).length === Object.keys(rule.params).length) return rule;
    missing = true;
    return { ...rule, params };
  });
  for (const rule of builtIn.rules)
    if (!rules.some((r) => r.id === rule.id)) {
      rules.push(rule);
      missing = true;
    }
  if (!missing) return plan;
  return { ...plan, ruleSet: { ...own, parameters, rules } };
}
