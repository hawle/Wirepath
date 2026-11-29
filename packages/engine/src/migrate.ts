import { SCHEMA_VERSION, type Plan } from "./schema.ts";
import { validatePlan } from "./serialize.ts";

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

/** The integer schemaVersion of raw plan JSON, or undefined when missing or malformed (left for validation). */
function readVersion(json: unknown): number | undefined {
  const version = (json as { schemaVersion?: unknown } | null)?.schemaVersion;
  return typeof version === "number" && Number.isInteger(version) ? version : undefined;
}

/**
 * Run the chain of migrations on raw plan JSON, in memory. Returns the JSON unchanged when it is
 * already current; throws PlanVersionError when it is newer than supported.
 */
export function migrateJson(json: unknown, migrations: Migrations = MIGRATIONS): unknown {
  const version = readVersion(json);
  if (version === undefined) return json;
  if (version > SCHEMA_VERSION) throw new PlanVersionError(version, SCHEMA_VERSION);
  let current = json;
  for (let v = version; v < SCHEMA_VERSION; v++) {
    const step = migrations[v];
    if (step === undefined) throw new Error(`no migration from schema version ${v} to ${v + 1}`);
    current = step(current);
  }
  return current;
}

/**
 * Raw plan JSON of any supported schema version to a validated current Plan. `upgraded` is true
 * when the JSON was from an older version.
 */
export function parseAnyPlan(json: unknown, migrations?: Migrations): { plan: Plan; upgraded: boolean } {
  const version = readVersion(json);
  const plan = validatePlan(migrateJson(json, migrations));
  return { plan, upgraded: version !== undefined && version < SCHEMA_VERSION };
}
