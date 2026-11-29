import type { Folder } from "./folder.ts";
import { nextId } from "./ids.ts";
import { SCHEMA_VERSION, type Level, type Plan } from "./schema.ts";
import { parsePlan, serializePlan } from "./serialize.ts";

const PLAN_PATH = "plan.json";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type NewLevel = Omit<Level, "id">;

export interface Project {
  /** The Working state. */
  readonly plan: Plan;
  /** Add a Level; returns its new, never-reused ID. */
  addLevel(level: NewLevel): string;
  removeLevel(id: string): void;
  /** Write the Working state to plan.json. */
  save(): Promise<void>;
}

function makeProject(folder: Folder, plan: Plan): Project {
  return {
    get plan() {
      return plan;
    },
    addLevel(level) {
      const counters = { ...plan.counters };
      const id = nextId(counters, "level");
      plan = { ...plan, counters, levels: [...plan.levels, { id, ...level }] };
      return id;
    },
    removeLevel(id) {
      if (!plan.levels.some((l) => l.id === id)) throw new Error(`level ${id} does not exist`);
      plan = { ...plan, levels: plan.levels.filter((l) => l.id !== id) };
    },
    async save() {
      await folder.write(PLAN_PATH, encoder.encode(serializePlan(plan)));
    },
  };
}

/** Create a new, empty project in the folder (writes plan.json). */
export async function createProject(folder: Folder, init: { name: string }): Promise<Project> {
  const project = makeProject(folder, {
    schemaVersion: SCHEMA_VERSION,
    name: init.name,
    supply: { phases: 3, voltageV: 230, mainFuseA: 25 },
    defaults: { ceilingHeightMm: 2700, wallThicknessMm: 100 },
    preferences: { noMixingCrossSections: true, neutralAtSwitch: true },
    counters: {},
    levels: [],
  });
  await project.save();
  return project;
}

/** Open the project in the folder; throws PlanInvalidError listing every error with its path. */
export async function openProject(folder: Folder): Promise<Project> {
  const bytes = await folder.read(PLAN_PATH);
  if (bytes === undefined) throw new Error(`${PLAN_PATH} not found in project folder`);
  return makeProject(folder, parsePlan(decoder.decode(bytes)));
}
