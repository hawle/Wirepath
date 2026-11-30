import { describe, expect, it } from "vitest";
import { createMemoryFolder, createProject, openProject, sameContent, type Folder } from "../src/index.ts";
import { clock, dec } from "./helpers.ts";

const level = { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 };
const setup = async () => {
  const folder = createMemoryFolder();
  const project = await createProject(folder, { name: "House", now: clock() });
  return { folder, project };
};
const snapshotFiles = async (folder: Folder) =>
  Object.fromEntries(
    await Promise.all(
      (await folder.list("snapshots/")).map(async (p) => [p, dec.decode(await folder.read(p))]),
    ),
  );

describe("Snapshot tree", () => {
  it("reads a Snapshot's plan back, without its last-Snapshot pointer", async () => {
    const { project } = await setup();
    project.addLevel(level);
    const id = await project.createSnapshot("a");
    project.addLevel({ ...level, name: "First floor", elevationMm: 2700 });
    const plan = await project.snapshotPlan(id);
    expect(plan.levels.map((l) => l.name)).toEqual(["Ground floor"]);
    expect(plan.lastSnapshotId).toBeUndefined();
    expect(sameContent(plan, project.plan)).toBe(false);
  });

  it("creates a named Snapshot file with a readable slug and lists it", async () => {
    const { folder, project } = await setup();
    project.addLevel(level);
    const id = await project.createSnapshot("First idea!");
    expect(id).toBe("snap-1");
    expect(await folder.list("snapshots/")).toEqual(["snapshots/snap-1-first-idea.json"]);
    expect(await project.listSnapshots()).toEqual([
      { id: "snap-1", name: "First idea!", parentId: null, createdAt: "2026-11-29T12:00:00.000Z" },
    ]);
  });

  it("chains parents, and the tree survives save and open", async () => {
    const { folder, project } = await setup();
    await project.createSnapshot("a");
    project.addLevel(level);
    await project.createSnapshot("b");
    const reopened = await openProject(folder);
    expect((await reopened.listSnapshots()).map((s) => [s.id, s.parentId])).toEqual([
      ["snap-1", null],
      ["snap-2", "snap-1"],
    ]);
  });

  it("restores a Snapshot into the Working state; unchanged work is not auto-saved", async () => {
    const { project } = await setup();
    project.addLevel(level);
    await project.createSnapshot("one level");
    project.addLevel({ ...level, name: "Upper" });
    await project.createSnapshot("two levels");
    await project.restoreSnapshot("snap-1");
    expect(project.plan.levels.map((l) => l.id)).toEqual(["level-1"]);
    expect((await project.listSnapshots()).map((s) => s.name)).toEqual(["one level", "two levels"]);
  });

  it("saves changed work as 'Before restoring <name>' first", async () => {
    const { project } = await setup();
    await project.createSnapshot("empty");
    project.addLevel(level);
    await project.restoreSnapshot("snap-1");
    const list = await project.listSnapshots();
    expect(list.map((s) => [s.id, s.name, s.parentId])).toEqual([
      ["snap-1", "empty", null],
      ["snap-2", "Before restoring empty", "snap-1"],
    ]);
    expect(project.plan.levels).toEqual([]);
  });

  it("branches: saving after a restore parents the new Snapshot on the restored one, and the pointer survives reopen", async () => {
    const { folder, project } = await setup();
    await project.createSnapshot("root");
    project.addLevel(level);
    await project.createSnapshot("later");
    await project.restoreSnapshot("snap-1");
    const reopened = await openProject(folder);
    reopened.addLevel({ ...level, name: "Other" });
    const id = await reopened.createSnapshot("branch");
    expect(id).toBe("snap-3");
    expect((await reopened.listSnapshots()).find((s) => s.id === id)!.parentId).toBe("snap-1");
  });

  it("never reuses Snapshot or object IDs across restores", async () => {
    const { project } = await setup();
    await project.createSnapshot("root");
    project.addLevel(level);
    await project.createSnapshot("later");
    await project.restoreSnapshot("snap-1");
    expect(project.addLevel(level)).toBe("level-2");
    expect(await project.createSnapshot("next")).toBe("snap-3");
  });

  it("never modifies Snapshot files after creation", async () => {
    const { folder, project } = await setup();
    await project.createSnapshot("root");
    project.addLevel(level);
    await project.createSnapshot("later");
    const before = await snapshotFiles(folder);
    project.addLevel(level);
    await project.restoreSnapshot("snap-1");
    await project.save();
    const after = await snapshotFiles(folder);
    for (const [path, content] of Object.entries(before)) expect(after[path]).toBe(content);
  });

  it("refuses to restore an unknown Snapshot", async () => {
    const { project } = await setup();
    await expect(project.restoreSnapshot("snap-9")).rejects.toThrow(/snap-9/);
  });
});
