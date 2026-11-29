import type { Folder } from "./folder.ts";
import { nextId } from "./ids.ts";
import { defaultCatalog, defaultRuleSet } from "./defaults.ts";
import {
  SNAPSHOT_COUNTER,
  SNAPSHOT_DIR,
  mergeCounters,
  parseSnapshot,
  sameContent,
  serializeSnapshot,
  snapshotPath,
  type SnapshotInfo,
} from "./snapshot.ts";
import { Catalog, SCHEMA_VERSION, Underlay, type Level, type Plan } from "./schema.ts";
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
  /** Store the floor plan image as its own file in the folder and reference it by name. */
  setUnderlay(image: { name: string; bytes: Uint8Array }, calibration: Underlay["calibration"], opacity?: number): Promise<void>;
  /** Edit the project's catalog (device, cable and conduit types); the result is validated. */
  updateCatalog(update: (catalog: Catalog) => Catalog): void;
  /** Write the Working state to plan.json. */
  save(): Promise<void>;
  /** Save the Working state as a new read-only Snapshot; returns its ID. Its parent is the Snapshot the Working state last came from. */
  createSnapshot(name: string): Promise<string>;
  /**
   * Replace the Working state with a Snapshot. Work changed since its last Snapshot is first
   * saved as "Before restoring <name>". ID counters never go back.
   */
  restoreSnapshot(id: string): Promise<void>;
  /** All Snapshots, ordered by ID. */
  listSnapshots(): Promise<SnapshotInfo[]>;
}

export interface ProjectOptions {
  /** Clock for Snapshot times; inject a fixed one in tests. Defaults to the system time. */
  now?: () => Date;
}

function makeProject(folder: Folder, plan: Plan, now: () => Date): Project {
  async function readSnapshot(id: string) {
    const path = (await folder.list(`${SNAPSHOT_DIR}${id}-`))[0];
    const bytes = path === undefined ? undefined : await folder.read(path);
    if (bytes === undefined) throw new Error(`snapshot ${id} does not exist`);
    return parseSnapshot(decoder.decode(bytes));
  }

  const project: Project = {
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
      if (!plan.levels.some((l) => l.id === id))
        throw new Error(`level ${id} does not exist`);
      plan = { ...plan, levels: plan.levels.filter((l) => l.id !== id) };
    },
    async setUnderlay(image, calibration, opacity = 1) {
      const underlay = Underlay.parse({ file: image.name, calibration, opacity });
      await folder.write(underlay.file, image.bytes);
      plan = { ...plan, underlay };
    },
    updateCatalog(update) {
      plan = { ...plan, catalog: Catalog.parse(update(structuredClone(plan.catalog))) };
    },
    async save() {
      await folder.write(PLAN_PATH, encoder.encode(serializePlan(plan)));
    },
    async createSnapshot(name) {
      const counters = { ...plan.counters };
      const id = nextId(counters, SNAPSHOT_COUNTER);
      const info: SnapshotInfo = {
        id,
        name,
        parentId: plan.lastSnapshotId ?? null,
        createdAt: now().toISOString(),
      };
      const counted = { ...plan, counters };
      await folder.write(
        snapshotPath(info),
        encoder.encode(serializeSnapshot(info, counted)),
      );
      plan = { ...counted, lastSnapshotId: id };
      await project.save();
      return id;
    },
    async restoreSnapshot(id) {
      const target = await readSnapshot(id);
      const last =
        plan.lastSnapshotId === undefined
          ? undefined
          : await readSnapshot(plan.lastSnapshotId);
      if (last === undefined || !sameContent(plan, last.plan)) {
        await project.createSnapshot(`Before restoring ${target.info.name}`);
      }
      plan = {
        ...target.plan,
        counters: mergeCounters(plan.counters, target.plan.counters),
        lastSnapshotId: id,
      };
      await project.save();
    },
    async listSnapshots() {
      const infos: SnapshotInfo[] = [];
      for (const path of await folder.list(SNAPSHOT_DIR)) {
        infos.push(parseSnapshot(decoder.decode(await folder.read(path))).info);
      }
      return infos.sort(
        (a, b) => Number(a.id.slice(5)) - Number(b.id.slice(5)),
      );
    },
  };
  return project;
}

/** Create a new, empty project in the folder (writes plan.json). */
export async function createProject(
  folder: Folder,
  init: { name: string } & ProjectOptions,
): Promise<Project> {
  const project = makeProject(
    folder,
    {
      schemaVersion: SCHEMA_VERSION,
      name: init.name,
      supply: { phases: 3, voltageV: 230, mainFuseA: 25 },
      defaults: { ceilingHeightMm: 2700, wallThicknessMm: 100 },
      preferences: { noMixingCrossSections: true, neutralAtSwitch: true },
      counters: {},
      underlay: null,
      levels: [],
      spaces: [],
      wallFaces: [],
      roomDividers: [],
      openings: [],
      atticAreas: [],
      devices: [],
      circuitGroups: [],
      waypoints: [],
      dismissedCrossings: [],
      catalog: defaultCatalog(),
      ruleSet: defaultRuleSet(),
    },
    init.now ?? (() => new Date()),
  );
  await project.save();
  return project;
}

/** Open the project in the folder; throws PlanInvalidError listing every error with its path. */
export async function openProject(
  folder: Folder,
  options: ProjectOptions = {},
): Promise<Project> {
  const bytes = await folder.read(PLAN_PATH);
  if (bytes === undefined)
    throw new Error(`${PLAN_PATH} not found in project folder`);
  return makeProject(
    folder,
    parsePlan(decoder.decode(bytes)),
    options.now ?? (() => new Date()),
  );
}
