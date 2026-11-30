import type { Folder } from "./folder.ts";
import { compareIds, lastIssuedId, nextId } from "./ids.ts";
import { applyEdit, EditError, type Edit } from "./edit.ts";
import { originOffset } from "./edits/underlays.ts";
import type { NewLevel } from "./edits/levels.ts";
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
import { SCHEMA_VERSION, Underlay, type Catalog, type Plan } from "./schema.ts";
import { sampleProjectFiles } from "./sample.ts";
import { PlanInvalidError, parseJsonText, serializePlan, validatePlan } from "./serialize.ts";

const PLAN_PATH = "plan.json";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type { NewLevel };

export interface Project {
  /** The Working state. */
  readonly plan: Plan;
  /**
   * Replace the Working state with an edited Plan (from `applyEdit`, or from the undo history via
   * `restorePlan`); the app calls it before every save or Snapshot. Throws PlanInvalidError when
   * the Plan is invalid or any of its ID counters is lower than the current one.
   */
  setPlan(plan: Plan): void;
  /** Add a Level with its Outdoor Space; returns the Level's new, never-reused ID. */
  addLevel(level: NewLevel): string;
  /** Remove a Level with everything on it (see the removeLevel edit). */
  removeLevel(id: string): void;
  /**
   * Write a floor plan image into the project folder, under a name that stays inside it. The
   * Plan's reference to it is the setUnderlay edit; the app writes the file first, then applies it.
   */
  storeImage(image: { name: string; bytes: Uint8Array }): Promise<void>;
  /** The bytes of an image file in the project folder, or undefined when there is none. */
  readImage(file: string): Promise<Uint8Array | undefined>;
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
  /** Edit the project's catalog (see the setCatalog edit). */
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
  /** The plan a Snapshot holds (migrated in memory if it is of an older schema), for comparing it with the Working state. */
  snapshotPlan(id: string): Promise<Plan>;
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

  /** The plan mutators are thin wrappers over edits, so they follow the same rules as any other change. */
  const edit = (e: Edit) => {
    plan = applyEdit(plan, e);
  };
  const writePlan = () => folder.write(PLAN_PATH, encoder.encode(serializePlan(plan)));
  const snapshot = (name: string) => writeSnapshot(name, serializeSnapshot);

  return {
    get plan() {
      return plan;
    },
    setPlan(next) {
      validatePlan(next);
      const errors = Object.entries(plan.counters)
        .filter(([type, n]) => (next.counters[type] ?? 0) < n)
        .map(([type, n]) => `counters.${type}: ${next.counters[type] ?? 0} is lower than the current ${n}`);
      if (errors.length > 0) throw new PlanInvalidError(errors);
      plan = next;
    },
    addLevel(level) {
      edit({ type: "addLevel", level });
      return lastIssuedId(plan.counters, "level");
    },
    removeLevel(id) {
      edit({ type: "removeLevel", levelId: id });
    },
    async storeImage(image) {
      const named = Underlay.shape.file.safeParse(image.name);
      if (!named.success) throw new EditError(`invalid image file name: ${image.name}`);
      await folder.write(image.name, image.bytes);
    },
    readImage: (file) => folder.read(file),
    async setUnderlay(levelId, image, calibration, opacity = 1) {
      const underlay = { levelId, file: image.name, calibration, offset: originOffset(calibration), opacity };
      // Applied first so a refused Underlay writes no file; the plan changes only after the write.
      const next = applyEdit(plan, { type: "setUnderlay", underlay });
      await folder.write(underlay.file, image.bytes);
      plan = next;
    },
    updateCatalog(update) {
      edit({ type: "setCatalog", catalog: update(structuredClone(plan.catalog)) });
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
    async snapshotPlan(id) {
      return (await readSnapshot(id)).plan;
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
