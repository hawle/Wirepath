import type { Folder } from "./folder.ts";
import { compareIds, nextId } from "./ids.ts";
import { newPlan } from "./defaults.ts";
import { parseAnyPlan } from "./migrate.ts";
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
import {
  ATTIC_CABLE_PLANE_ABOVE_CEILING_MM,
  Catalog,
  SCHEMA_VERSION,
  Underlay,
  type Level,
  type Plan,
} from "./schema.ts";
import { sampleProjectFiles } from "./sample.ts";
import { parseJsonText, serializePlan } from "./serialize.ts";

const PLAN_PATH = "plan.json";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** A Level to add; its attic cable plane defaults to 250 mm above its ceiling. */
export type NewLevel = Omit<Level, "id" | "atticCablePlaneMm"> & { atticCablePlaneMm?: number };

export interface Project {
  /** The Working state. */
  readonly plan: Plan;
  /** Add a Level with its Outdoor Space; returns the Level's new, never-reused ID. */
  addLevel(level: NewLevel): string;
  /** Remove a Level with its Outdoor Space and its Underlay. */
  removeLevel(id: string): void;
  /**
   * Store a Level's floor plan image as its own file in the folder and reference it by name,
   * replacing the Level's Underlay. Calibration point A is placed on the plan origin.
   */
  setUnderlay(
    levelId: string,
    image: { name: string; bytes: Uint8Array },
    calibration: Underlay["calibration"],
    opacity?: number,
  ): Promise<void>;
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

function makeProject(
  folder: Folder,
  plan: Plan,
  options: ProjectOptions,
  /** An older plan.json as opened; kept until the first write so it can become the upgrade Snapshot. */
  pendingUpgrade?: unknown,
): Project {
  const now = options.now ?? (() => new Date());

  async function readSnapshot(id: string) {
    const path = (await folder.list(`${SNAPSHOT_DIR}${id}-`))[0];
    const bytes = path === undefined ? undefined : await folder.read(path);
    if (bytes === undefined) throw new Error(`snapshot ${id} does not exist`);
    return parseSnapshot(decoder.decode(bytes));
  }

  /**
   * Write a new Snapshot file and point the Working state at it (plan.json is not written).
   * `text` renders the file from its metadata and the plan with the new counters.
   */
  async function writeSnapshot(name: string, text: (info: SnapshotInfo, counted: Plan) => string) {
    const counters = { ...plan.counters };
    const id = nextId(counters, SNAPSHOT_COUNTER);
    const info: SnapshotInfo = {
      id,
      name,
      parentId: plan.lastSnapshotId ?? null,
      createdAt: now().toISOString(),
    };
    const counted = { ...plan, counters };
    await folder.write(snapshotPath(info), encoder.encode(text(info, counted)));
    plan = { ...counted, lastSnapshotId: id };
    return id;
  }

  /**
   * Every write starts here. The first write after opening an older plan keeps the original,
   * un-migrated plan as a Snapshot before plan.json is overwritten.
   */
  async function beginWrite() {
    if (pendingUpgrade === undefined) return;
    const original = pendingUpgrade;
    pendingUpgrade = undefined;
    await writeSnapshot(`Before upgrade to schema v${SCHEMA_VERSION}`, (info) =>
      serializeRawSnapshot(info, original),
    );
  }

  const writePlan = () => folder.write(PLAN_PATH, encoder.encode(serializePlan(plan)));
  const snapshot = (name: string) => writeSnapshot(name, serializeSnapshot);

  return {
    get plan() {
      return plan;
    },
    addLevel(level) {
      const counters = { ...plan.counters };
      const id = nextId(counters, "level");
      const outdoor = {
        id: nextId(counters, "space"),
        levelId: id,
        kind: "outdoor",
        roomType: "outdoor",
        name: "Outdoor",
      } as const;
      plan = {
        ...plan,
        counters,
        levels: [
          ...plan.levels,
          {
            id,
            atticCablePlaneMm: level.ceilingHeightMm + ATTIC_CABLE_PLANE_ABOVE_CEILING_MM,
            ...level,
          },
        ],
        spaces: [...plan.spaces, outdoor],
      };
      return id;
    },
    removeLevel(id) {
      if (!plan.levels.some((l) => l.id === id)) throw new Error(`level ${id} does not exist`);
      plan = {
        ...plan,
        levels: plan.levels.filter((l) => l.id !== id),
        spaces: plan.spaces.filter((s) => !(s.levelId === id && s.kind === "outdoor")),
        underlays: plan.underlays.filter((u) => u.levelId !== id),
      };
    },
    async setUnderlay(levelId, image, calibration, opacity = 1) {
      if (!plan.levels.some((l) => l.id === levelId)) throw new Error(`level ${levelId} does not exist`);
      const { pointA, pointB, realLengthMm } = calibration;
      const mmPerPx = realLengthMm / Math.hypot(pointB.x - pointA.x, pointB.y - pointA.y);
      // `|| 0` turns -0 into 0.
      const offset = { x: Math.round(-pointA.x * mmPerPx) || 0, y: Math.round(-pointA.y * mmPerPx) || 0 };
      const underlay = Underlay.parse({ levelId, file: image.name, calibration, offset, opacity });
      await folder.write(underlay.file, image.bytes);
      plan = { ...plan, underlays: [...plan.underlays.filter((u) => u.levelId !== levelId), underlay] };
    },
    updateCatalog(update) {
      plan = { ...plan, catalog: Catalog.parse(update(structuredClone(plan.catalog))) };
    },
    async save() {
      await beginWrite();
      await writePlan();
    },
    async createSnapshot(name) {
      await beginWrite();
      const id = await snapshot(name);
      await writePlan();
      return id;
    },
    async restoreSnapshot(id) {
      await beginWrite();
      const lastId = plan.lastSnapshotId;
      const [target, last] = await Promise.all([
        readSnapshot(id),
        lastId === undefined ? undefined : readSnapshot(lastId),
      ]);
      if (last === undefined || !sameContent(plan, last.plan)) {
        await snapshot(`Before restoring ${target.info.name}`);
      }
      plan = {
        ...target.plan,
        counters: mergeCounters(plan.counters, target.plan.counters),
        lastSnapshotId: id,
      };
      await writePlan();
    },
    async listSnapshots() {
      const paths = await folder.list(SNAPSHOT_DIR);
      const files = await Promise.all(paths.map((path) => folder.read(path)));
      return files
        .map((bytes) => parseSnapshot(decoder.decode(bytes)).info)
        .sort((a, b) => compareIds(a.id, b.id));
    },
  };
}

/** Create a new, empty project in the folder (writes plan.json). */
export async function createProject(
  folder: Folder,
  init: { name: string } & ProjectOptions,
): Promise<Project> {
  const project = makeProject(folder, newPlan(init.name), init);
  await project.save();
  return project;
}

/** Open the project in the folder; throws PlanInvalidError listing every error with its path. */
export async function openProject(folder: Folder, options: ProjectOptions = {}): Promise<Project> {
  const bytes = await folder.read(PLAN_PATH);
  if (bytes === undefined) throw new Error(`${PLAN_PATH} not found in project folder`);
  const original = parseJsonText(decoder.decode(bytes));
  const { plan, upgraded } = parseAnyPlan(original);
  return makeProject(folder, plan, options, upgraded ? original : undefined);
}

/**
 * Create a new project in the folder from the sample project (the house of the example floor
 * plan): writes plan.json and the floor plan image, and returns the opened Project. There is no
 * snapshots/ folder to write: a Folder holds files only, and the first Snapshot creates it.
 */
export async function createProjectFromSample(
  folder: Folder,
  options: ProjectOptions = {},
): Promise<Project> {
  for (const file of sampleProjectFiles()) await folder.write(file.path, file.content);
  return openProject(folder, options);
}
