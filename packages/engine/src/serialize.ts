import { compareIds } from "./ids.ts";
import { checkReferences } from "./references.ts";
import { Plan } from "./schema.ts";

const byId = <T extends { id: string }>(items: T[]): T[] => [...items].sort((a, b) => compareIds(a.id, b.id));

/**
 * Stable plan.json text: zod emits keys in schema order, arrays are sorted by ID,
 * counters by key, 2-space indent, trailing newline.
 */
export function serializePlan(plan: Plan): string {
  const parsed = Plan.parse(plan);
  const stable: Plan = {
    ...parsed,
    counters: Object.fromEntries(Object.entries(parsed.counters).sort(([a], [b]) => (a < b ? -1 : 1))),
    levels: byId(parsed.levels),
    spaces: byId(parsed.spaces),
    wallFaces: byId(parsed.wallFaces),
    roomDividers: byId(parsed.roomDividers),
    openings: byId(parsed.openings),
    atticAreas: byId(parsed.atticAreas),
    devices: byId(parsed.devices),
    circuitGroups: byId(parsed.circuitGroups),
    waypoints: byId(parsed.waypoints),
    dismissedCrossings: byId(parsed.dismissedCrossings),
    catalog: {
      deviceTypes: byId(parsed.catalog.deviceTypes),
      cableTypes: byId(parsed.catalog.cableTypes),
      conduitTypes: byId(parsed.catalog.conduitTypes),
    },
    ruleSet: { ...parsed.ruleSet, rules: byId(parsed.ruleSet.rules) },
    walls: byId(parsed.walls),
    boxes: byId(parsed.boxes),
    circuits: byId(parsed.circuits),
    switchedOutputs: byId(parsed.switchedOutputs),
    cables: byId(parsed.cables),
    routes: byId(parsed.routes),
    segments: byId(parsed.segments),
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
  const dangling = checkReferences(result.data);
  if (dangling.length > 0) throw new PlanInvalidError(dangling);
  return result.data;
}
