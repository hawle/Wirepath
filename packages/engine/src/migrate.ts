import { SCHEMA_VERSION, type Plan } from "./schema.ts";
import { PlanInvalidError, parsePlan } from "./serialize.ts";

/** A pure step on raw JSON: a plan at schema version N in, the same plan at version N + 1 out. */
export type Migration = (plan: any) => unknown;

/**
 * Migrations by the version they start from: `{ 1: v1ToV2 }` upgrades a v1 plan to v2.
 * Production code uses MIGRATIONS below; tests inject their own through `ProjectOptions.migrations`.
 */
export type Migrations = Readonly<Record<number, Migration>>;

/**
 * Every migration Wirepath ships. Empty while the schema is at version 1.
 * To change the schema: bump SCHEMA_VERSION to N + 1 and add `N: (plan) => ...` here.
 */
export const MIGRATIONS: Migrations = {};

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

/**
 * Run the chain of migrations on raw plan JSON, in memory. Returns the JSON unchanged when it is
 * already current; throws PlanVersionError when it is newer than supported.
 * A missing or non-integer version is left for validation to report.
 */
export function migrateJson(json: unknown, migrations: Migrations = MIGRATIONS): unknown {
  const version = (json as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version)) return json;
  if (version > SCHEMA_VERSION) throw new PlanVersionError(version, SCHEMA_VERSION);
  let current = json;
  for (let v = version; v < SCHEMA_VERSION; v++) {
    const step = migrations[v];
    if (step === undefined) throw new Error(`no migration from schema version ${v} to ${v + 1}`);
    current = step(current);
  }
  return current;
}

/** Parse plan text of any supported schema version into a current Plan. */
export function parseAnyPlan(text: string, migrations?: Migrations): { plan: Plan; original: unknown } {
  let original: unknown;
  try {
    original = JSON.parse(text);
  } catch (e) {
    throw new PlanInvalidError([`$: not valid JSON (${(e as Error).message})`]);
  }
  const plan = parsePlan(JSON.stringify(migrateJson(original, migrations)));
  return { plan, original };
}

/** Whether the raw JSON is from an older schema version than the current one. */
export function isOlder(json: unknown): boolean {
  const version = (json as { schemaVersion?: unknown } | null)?.schemaVersion;
  return typeof version === "number" && version < SCHEMA_VERSION;
}
