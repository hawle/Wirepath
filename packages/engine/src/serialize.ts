import { compareIds } from "./ids.ts";
import { Plan } from "./schema.ts";

/**
 * Stable plan.json text: zod emits keys in schema order, arrays are sorted by ID,
 * counters by key, 2-space indent, trailing newline.
 */
export function serializePlan(plan: Plan): string {
  const parsed = Plan.parse(plan);
  const stable: Plan = {
    ...parsed,
    counters: Object.fromEntries(Object.entries(parsed.counters).sort(([a], [b]) => (a < b ? -1 : 1))),
    levels: [...parsed.levels].sort((a, b) => compareIds(a.id, b.id)),
  };
  return JSON.stringify(stable, null, 2) + "\n";
}

export class PlanInvalidError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(`plan.json is invalid:\n${errors.join("\n")}`);
    this.name = "PlanInvalidError";
    this.errors = errors;
  }
}

export function parsePlan(text: string): Plan {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new PlanInvalidError([`$: not valid JSON (${(e as Error).message})`]);
  }
  const result = Plan.safeParse(json);
  if (!result.success) {
    throw new PlanInvalidError(
      result.error.issues.map((i) => {
        const path = i.path.reduce<string>(
          (acc, p) => (typeof p === "number" ? `${acc}[${p}]` : acc ? `${acc}.${String(p)}` : String(p)),
          "",
        );
        return `${path || "$"}: ${i.message}`;
      }),
    );
  }
  return result.data;
}
