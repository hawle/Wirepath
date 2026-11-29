import type { Folder } from "./folder.ts";
import { nextId } from "./ids.ts";
import { defaultCatalog, defaultRuleSet } from "./defaults.ts";
import { isOlder, parseAnyPlan, type Migrations } from "./migrate.ts";
import {
  SNAPSHOT_COUNTER,
  SNAPSHOT_DIR,
  mergeCounters,
  parseSnapshot,
  sameContent,
  serializeRawSnapshot,
  serializeSnapshot,
  snapshotPath,
  type SnapshotInfo,
} from "./snapshot.ts";
import { Catalog, SCHEMA_VERSION, Underlay, type Level, type Plan } from "./schema.ts";
import { sampleProjectFiles } from "./sample.ts";
import { serializePlan } from "./serialize.ts";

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
  /**
   * Test seam: replaces the shipped migrations (see MIGRATIONS in migrate.ts), so tests can prove
   * the mechanism while the schema is still at version 1. Leave unset in production.
   */
  migrations?: Migrations;
}

/** An older plan.json as opened; kept until the first save so it can become the upgrade Snapshot. */
interface PendingUpgrade {
  original: unknown;
}

function makeProject(
  folder: Folder,
  plan: Plan,
  now: () => Date,
  migrations?: Migrations,
  pendingUpgrade?: PendingUpgrade,
): Project {
  async function readSnapshot(id: string) {
    const path = (await folder.list(`${SNAPSHOT_DIR}${id}-`))[0];
    const bytes = path === undefined ? undefined : await folder.read(path);
    if (bytes === undefined) throw new Error(`snapshot ${id} does not exist`);
    return parseSnapshot(decoder.decode(bytes), migrations);
  }

  /**
   * The first write after opening an older plan: keep the original, un-migrated plan as a
   * Snapshot before plan.json is overwritten. Its parent is the old plan's last Snapshot, if any.
   */
  async function ensureUpgradeSnapshot() {
    if (pendingUpgrade === undefined) return;
    const counters = { ...plan.counters };
    const id = nextId(counters, SNAPSHOT_COUNTER);
    const info: SnapshotInfo = {
      id,
      name: `Before upgrade to schema v${SCHEMA_VERSION}`,
      parentId: plan.lastSnapshotId ?? null,
      createdAt: now().toISOString(),
    };
    await folder.write(
      snapshotPath(info),
      encoder.encode(serializeRawSnapshot(info, pendingUpgrade.original)),
    );
    plan = { ...plan, counters, lastSnapshotId: id };
    pendingUpgrade = undefined;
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
      await ensureUpgradeSnapshot();
      await folder.write(PLAN_PATH, encoder.encode(serializePlan(plan)));
    },
    async createSnapshot(name) {
      await ensureUpgradeSnapshot();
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
      await ensureUpgradeSnapshot();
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
        infos.push(parseSnapshot(decoder.decode(await folder.read(path)), migrations).info);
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
      walls: [],
      boxes: [],
      circuits: [],
      switchedOutputs: [],
      cables: [],
      routes: [],
      segments: [],
      catalog: defaultCatalog(),
      ruleSet: defaultRuleSet(),
    },
    init.now ?? (() => new Date()),
    init.migrations,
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
  const { plan, original } = parseAnyPlan(decoder.decode(bytes), options.migrations);
  return makeProject(
    folder,
    plan,
    options.now ?? (() => new Date()),
    options.migrations,
    isOlder(original) ? { original } : undefined,
  );
}

/**
 * Create a new project in the folder from the sample project (the house of the example floor
 * plan): writes plan.json and the floor plan image, and returns the opened Project. There is no
 * snapshots/ folder to write: a Folder holds files only, and the first Snapshot creates it.
 */
export async function createProjectFromSample(folder: Folder, options: ProjectOptions = {}): Promise<Project> {
  for (const file of sampleProjectFiles()) await folder.write(file.path, file.content);
  return openProject(folder, options);
}
