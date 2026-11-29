import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PlanVersionError,
  createMemoryFolder,
  createProject,
  openProject,
  type Folder,
} from "../src/index.ts";
import { clock, enc, text } from "./helpers.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

/** The Milestone 1 sample project's plan.json (schema version 1), exactly as Wirepath shipped it. */
const sampleV1 = fixture("sample-v1.json");
const v1 = (): any => JSON.parse(sampleV1);

const folderWith = async (files: Record<string, string>): Promise<Folder> => {
  const folder = createMemoryFolder();
  for (const [path, text] of Object.entries(files)) await folder.write(path, enc.encode(text));
  return folder;
};
const open = (folder: Folder) => openProject(folder, { now: clock() });
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

describe("schema migrations", () => {
  it("opens a v1 plan as v2 in memory and touches no file until the first save", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    expect(project.plan.schemaVersion).toBe(2);
    expect(project.plan.name).toBe("Sample house");
    expect(await text(folder, "plan.json")).toBe(sampleV1);
    expect(await folder.list("snapshots/")).toEqual([]);
  });

  it("keeps the original as 'Before upgrade to schema v2' on the first save only", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    await project.save();
    expect(await project.listSnapshots()).toEqual([
      {
        id: "snap-1",
        name: "Before upgrade to schema v2",
        parentId: null,
        createdAt: "2026-11-29T12:00:00.000Z",
      },
    ]);
    const [path] = (await folder.list("snapshots/")) as [string];
    expect(JSON.parse(await text(folder, path)).plan).toEqual(v1());
    expect(JSON.parse(await text(folder, "plan.json")).schemaVersion).toBe(2);
    expect(project.plan.lastSnapshotId).toBe("snap-1");

    await project.save();
    expect(await folder.list("snapshots/")).toEqual([path]);
    const reopened = await open(folder);
    await reopened.save();
    expect(await folder.list("snapshots/")).toEqual([path]);
  });

  it("the upgrade Snapshot can be restored, migrating it in memory", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    await project.save();
    project.addLevel({ name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 });
    await project.restoreSnapshot("snap-1");
    expect(project.plan.levels.map((l) => l.id)).toEqual(["level-1"]);
    expect(project.plan.schemaVersion).toBe(2);
    expect(project.plan.counters.level).toBe(2);
  });

  it("puts the upgrade Snapshot before a user Snapshot created first", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    await project.createSnapshot("mine");
    expect((await project.listSnapshots()).map((s) => [s.id, s.name, s.parentId])).toEqual([
      ["snap-1", "Before upgrade to schema v2", null],
      ["snap-2", "mine", "snap-1"],
    ]);
  });

  it("continues an old plan's Snapshot tree and leaves old Snapshot files byte-identical", async () => {
    const plan = { ...v1(), counters: { ...v1().counters, snap: 1 }, lastSnapshotId: "snap-1" };
    const old = json({
      id: "snap-1",
      name: "Early idea",
      parentId: null,
      createdAt: "2026-01-01T10:00:00.000Z",
      plan: { ...v1(), name: "Early house", counters: { ...v1().counters, snap: 1 } },
    });
    const folder = await folderWith({ "plan.json": json(plan), "snapshots/snap-1-early-idea.json": old });
    const project = await open(folder);
    await project.save();
    expect((await project.listSnapshots()).map((s) => [s.id, s.parentId])).toEqual([
      ["snap-1", null],
      ["snap-2", "snap-1"],
    ]);
    await project.restoreSnapshot("snap-1");
    expect(project.plan.name).toBe("Early house");
    expect(project.plan.lastSnapshotId).toBe("snap-1");
    expect(await text(folder, "snapshots/snap-1-early-idea.json")).toBe(old);
  });

  it("refuses a newer plan, naming both versions", async () => {
    const folder = await folderWith({ "plan.json": fixture("plan-v7.json") });
    const err = await open(folder).catch((e) => e);
    expect(err).toBeInstanceOf(PlanVersionError);
    expect(err).toMatchObject({ fileVersion: 7, supportedVersion: 2 });
    expect(err.message).toBe("plan is schema version 7, but this Wirepath supports up to version 2");
  });

  it("refuses a newer Snapshot when listing", async () => {
    const future = { id: "snap-1", name: "future", parentId: null, createdAt: "2027-01-01T00:00:00.000Z" };
    const folder = await folderWith({
      "plan.json": sampleV1,
      "snapshots/snap-1-future.json": json({ ...future, plan: { ...v1(), schemaVersion: 9 } }),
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
