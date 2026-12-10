import type { z } from "zod";
import { compareIds } from "./ids.ts";
import { checkInvariants } from "./invariants.ts";
import { checkReferences } from "./references.ts";
import { Plan } from "./schema.ts";

export class PlanInvalidError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(`plan.json is invalid:\n${errors.join("\n")}`);
    this.name = "PlanInvalidError";
    this.errors = errors;
  }
}

/** Zod issues as `<json path>: <message>`, e.g. `devices[12].spaceId: ...`. */
export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => {
    const path = i.path.reduce<string>(
      (acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${String(p)}` : String(p)),
      "",
    );
    return `${path || "$"}: ${i.message}`;
  });
}

/** JSON text to a value; a syntax error becomes a PlanInvalidError. */
export function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new PlanInvalidError([`$: not valid JSON (${(e as Error).message})`]);
  }
}

/**
 * Check shape, then references and invariants, of a current-version plan; throws PlanInvalidError
 * listing every error.
 */
export function validatePlan(json: unknown): Plan {
  const result = Plan.safeParse(json);
  if (!result.success) throw new PlanInvalidError(formatIssues(result.error));
  const errors = [...checkReferences(result.data), ...checkInvariants(result.data)];
  if (errors.length > 0) throw new PlanInvalidError(errors);
  return result.data;
}

export function parsePlan(text: string): Plan {
  return validatePlan(parseJsonText(text));
}

const hasId = (x: unknown): x is { id: string } =>
  typeof x === "object" && x !== null && typeof (x as { id?: unknown }).id === "string";

/** Every array of objects with an `id`, at any depth, sorted by ID; everything else kept in order. */
function sortCollections(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(sortCollections);
    return items.length > 0 && items.every(hasId) ? items.sort((a, b) => compareIds(a.id, b.id)) : items;
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sortCollections(v)]));
  }
  return value;
}

/**
 * The plan in its stable form: zod key order, collections sorted by ID (Underlays, which have
 * none, by Level ID; Meters, whose order the schema fixes, as they are), counters sorted by key.
 */
export function stablePlan(plan: Plan): Plan {
  const parsed = Plan.parse(plan);
  const sorted = sortCollections(parsed) as Plan;
  return {
    ...sorted,
    meters: parsed.meters.map((m) => sortCollections(m) as typeof m),
    underlays: sorted.underlays.sort((a, b) => compareIds(a.levelId, b.levelId)),
    counters: Object.fromEntries(Object.entries(parsed.counters).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
}

/** Stable plan.json text: the stable plan, 2-space indent, trailing newline. */
export function serializePlan(plan: Plan): string {
  return JSON.stringify(stablePlan(plan), null, 2) + "\n";
}
