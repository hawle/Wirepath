import { applyEdit, createMemoryFolder, createProjectFromSample, type Project } from "@wirepath/engine";
import { beforeEach, describe, expect, it } from "vitest";
import type { StorageMode } from "../storage/mode.ts";
import { changedSinceSnapshot, isDirty, sessionStore } from "./store.ts";

const state = () => sessionStore.getState();
const setUnit = (lengthUnit: "mm" | "cm" | "m") =>
  state().commitPlan(applyEdit(state().plan!, { type: "setPreferences", preferences: { lengthUnit } }));
const unit = () => state().plan!.preferences.lengthUnit;
const names = () => state().snapshots.map((s) => s.name);

let project: Project;
const zip: StorageMode = { kind: "zip", flush: async () => {} };

beforeEach(async () => {
  state().closeProject();
  project = await createProjectFromSample(createMemoryFolder());
  state().openProject(project, { storage: zip });
});

describe("taking a Snapshot", () => {
  it("saves the top of the undo stack, lists it and points the Working state at it", async () => {
    setUnit("cm");
    expect(await state().takeSnapshot("v1")).toBeNull();
    await state().refreshSnapshots();
    expect(names()).toEqual(["v1"]);
    expect(state().plan!.lastSnapshotId).toBe(state().snapshots[0]!.id);
    expect(await project.snapshotPlan(state().snapshots[0]!.id)).toMatchObject({
      preferences: { lengthUnit: "cm" },
    });
  });

  it("is not undoable: undo steps back through edits and the Snapshot stays", async () => {
    setUnit("cm");
    await state().takeSnapshot("v1");
    setUnit("m");
    state().undo();
    expect(unit()).toBe("cm");
    state().undo();
    expect(unit()).toBe("mm");
    await state().refreshSnapshots();
    expect(names()).toEqual(["v1"]);
    expect(state().plan!.lastSnapshotId).toBeDefined();
  });

  it("leaves the project able to save and to be edited again afterwards", async () => {
    await state().takeSnapshot("v1");
    setUnit("m");
    await state().saveProject();
    expect(state().saveError).toBeNull();
    expect(project.plan.preferences.lengthUnit).toBe("m");
  });

  it("marks a zip project unsaved, since the .zip must carry the Snapshot", async () => {
    await state().takeSnapshot("v1");
    expect(isDirty(state())).toBe(true);
  });

  it("leaves a project unsaved only when its storage mode has not already kept the Snapshot", async () => {
    const written: string[] = [];
    state().openProject(project, {
      storage: {
        kind: "folder",
        flush: async () => {},
        afterSnapshotWrite: async () => void written.push("x"),
      },
    });
    await state().takeSnapshot("v1");
    expect(written).toEqual(["x"]);
    expect(isDirty(state())).toBe(false);
  });

  it("refuses with the reason when the name is empty, and writes nothing", async () => {
    expect(await state().takeSnapshot("  ")).toMatch(/name/i);
    await state().refreshSnapshots();
    expect(names()).toEqual([]);
  });
});

describe("the source Snapshot", () => {
  it("is unchanged right after a Snapshot, changed after an edit, unchanged again after undo", async () => {
    await state().takeSnapshot("v1");
    await state().refreshSnapshots();
    expect(changedSinceSnapshot(state())).toBe(false);
    setUnit("cm");
    expect(changedSinceSnapshot(state())).toBe(true);
    state().undo();
    expect(changedSinceSnapshot(state())).toBe(false);
  });

  it("is never 'changed' when the Working state came from no Snapshot", async () => {
    setUnit("cm");
    await state().refreshSnapshots();
    expect(changedSinceSnapshot(state())).toBe(false);
  });
});

describe("restoring a Snapshot", () => {
  const firstId = () => state().snapshots.find((s) => s.name === "v1")!.id;

  it("replaces the Working state, clears undo and redo, and keeps the work as 'Before restoring'", async () => {
    await state().takeSnapshot("v1");
    setUnit("cm");
    setUnit("m");
    state().undo();
    await state().refreshSnapshots();
    expect(await state().restoreSnapshot(firstId())).toBeNull();
    expect(unit()).toBe("mm");
    expect(state().canUndo).toBe(false);
    expect(state().canRedo).toBe(false);
    expect(names()).toEqual(["v1", "Before restoring v1"]);
    expect(state().plan!.lastSnapshotId).toBe(firstId());
    expect(changedSinceSnapshot(state())).toBe(false);
  });

  it("restores the work done after a Snapshot, from the top of the undo stack", async () => {
    await state().takeSnapshot("v1");
    setUnit("cm");
    await state().refreshSnapshots();
    await state().restoreSnapshot(firstId());
    const before = state().snapshots.find((s) => s.name === "Before restoring v1")!;
    expect(await project.snapshotPlan(before.id)).toMatchObject({ preferences: { lengthUnit: "cm" } });
  });

  it("keeps the Plan editable and savable afterwards", async () => {
    await state().takeSnapshot("v1");
    setUnit("cm");
    await state().refreshSnapshots();
    await state().restoreSnapshot(firstId());
    setUnit("m");
    await state().saveProject();
    expect(state().saveError).toBeNull();
    expect(state().canUndo).toBe(true);
  });

  it("refuses with a reason for a Snapshot that does not exist", async () => {
    expect(await state().restoreSnapshot("snap-99")).toMatch(/snap-99/);
    expect(state().plan).not.toBeNull();
  });
});
