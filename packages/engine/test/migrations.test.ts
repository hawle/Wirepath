import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PlanVersionError,
  createMemoryFolder,
  createProject,
  openProject,
  type Folder,
} from "../src/index.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const enc = new TextEncoder();
const dec = new TextDecoder();
const clock = () => {
  let n = 0;
  return () => new Date(Date.UTC(2026, 10, 29, 12, 0, n++));
};

// Test-only migration: schema v0 called the project name "title" and lacked every later field,
// so the migration fills those from a fresh project (keeps the fixtures small as the schema grows).
const fresh = (await createProject(createMemoryFolder(), { name: "" })).plan;
const migrations = {
  0: (plan: any) => {
    const { title, ...rest } = plan;
    return { ...fresh, ...rest, schemaVersion: 1, name: title };
  },
};

const folderWith = async (files: Record<string, string>): Promise<Folder> => {
  const folder = createMemoryFolder();
  for (const [path, text] of Object.entries(files)) await folder.write(path, enc.encode(text));
  return folder;
};
const text = async (folder: Folder, path: string) => dec.decode((await folder.read(path))!);
const open = (folder: Folder) => openProject(folder, { now: clock(), migrations });

describe("schema migrations", () => {
  it("migrates an older plan in memory and touches no file until the first save", async () => {
    const folder = await folderWith({ "plan.json": fixture("plan-v0.json") });
    const project = await open(folder);
    expect(project.plan.schemaVersion).toBe(1);
    expect(project.plan.name).toBe("Old house");
    expect(await text(folder, "plan.json")).toBe(fixture("plan-v0.json"));
    expect(await folder.list("snapshots/")).toEqual([]);
  });

  it("creates 'Before upgrade to schema v1' holding the original plan on the first save only", async () => {
    const folder = await folderWith({ "plan.json": fixture("plan-v0.json") });
    const project = await open(folder);
    await project.save();
    expect(await project.listSnapshots()).toEqual([
      {
        id: "snap-1",
        name: "Before upgrade to schema v1",
        parentId: null,
        createdAt: "2026-11-29T12:00:00.000Z",
      },
    ]);
    const [path] = (await folder.list("snapshots/")) as [string];
    expect(JSON.parse(await text(folder, path)).plan).toEqual(JSON.parse(fixture("plan-v0.json")));
    expect(JSON.parse(await text(folder, "plan.json")).schemaVersion).toBe(1);
    expect(project.plan.lastSnapshotId).toBe("snap-1");

    await project.save();
    expect(await folder.list("snapshots/")).toEqual([path]);
    const reopened = await open(folder);
    await reopened.save();
    expect(await folder.list("snapshots/")).toEqual([path]);
  });

  it("the upgrade Snapshot can be restored, migrating it in memory", async () => {
    const folder = await folderWith({ "plan.json": fixture("plan-v0.json") });
    const project = await open(folder);
    await project.save();
    project.addLevel({ name: "Upper", elevationMm: 2800, ceilingHeightMm: 2700 });
    await project.restoreSnapshot("snap-1");
    expect(project.plan.levels.map((l) => l.id)).toEqual(["level-1"]);
    expect(project.plan.name).toBe("Old house");
    expect(project.plan.counters.level).toBe(2);
  });

  it("puts the upgrade Snapshot before a user Snapshot created first", async () => {
    const folder = await folderWith({ "plan.json": fixture("plan-v0.json") });
    const project = await open(folder);
    await project.createSnapshot("mine");
    expect((await project.listSnapshots()).map((s) => [s.id, s.name, s.parentId])).toEqual([
      ["snap-1", "Before upgrade to schema v1", null],
      ["snap-2", "mine", "snap-1"],
    ]);
  });

  it("continues an old plan's Snapshot tree and leaves old Snapshot files byte-identical", async () => {
    const old = fixture("snapshot-v0.json");
    const folder = await folderWith({
      "plan.json": fixture("plan-v0-with-snapshot.json"),
      "snapshots/snap-1-early-idea.json": old,
    });
    const project = await open(folder);
    await project.save();
    expect((await project.listSnapshots()).map((s) => [s.id, s.parentId])).toEqual([
      ["snap-1", null],
      ["snap-2", "snap-1"],
    ]);
    await project.restoreSnapshot("snap-1");
    expect(project.plan.name).toBe("Old house");
    expect(project.plan.lastSnapshotId).toBe("snap-1");
    expect(await text(folder, "snapshots/snap-1-early-idea.json")).toBe(old);
  });

  it("refuses a newer plan, naming both versions", async () => {
    const folder = await folderWith({ "plan.json": fixture("plan-v7.json") });
    const err = await open(folder).catch((e) => e);
    expect(err).toBeInstanceOf(PlanVersionError);
    expect(err).toMatchObject({ fileVersion: 7, supportedVersion: 1 });
    expect(err.message).toBe("plan is schema version 7, but this Wirepath supports up to version 1");
  });

  it("refuses a newer Snapshot when listing", async () => {
    const folder = await folderWith({
      "plan.json": fixture("plan-v0.json"),
      "snapshots/snap-1-future.json": fixture("snapshot-v0.json").replace(
        '"schemaVersion": 0',
        '"schemaVersion": 9',
      ),
    });
    const project = await open(folder);
    await expect(project.listSnapshots()).rejects.toBeInstanceOf(PlanVersionError);
  });

  it("does nothing for a plan already at the current version", async () => {
    const folder = createMemoryFolder();
    await createProject(folder, { name: "House" });
    const project = await openProject(folder);
    await project.save();
    expect(await folder.list("snapshots/")).toEqual([]);
  });
});
