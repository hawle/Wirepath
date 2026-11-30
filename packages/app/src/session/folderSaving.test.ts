import { applyEdit, createProjectFromSample, openProject, type Project } from "@wirepath/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDirectoryFolder } from "../storage/directoryFolder.ts";
import { folderStorage } from "../storage/folderStorage.ts";
import type { RecentProject } from "../storage/recentProject.ts";
import { fakeDirectory, type FakeDirectory } from "../test/fakeDirectory.ts";
import { AUTOSAVE_DELAY_MS, startAutosave } from "./autosave.ts";
import { createSessionStore, isDirty } from "./store.ts";

let store: ReturnType<typeof createSessionStore>;
let dir: FakeDirectory;
let project: Project;
let downloads: { fileName: string; bytes: Uint8Array }[];
let stop: () => void;

const get = () => store.getState();
const plans = () => dir.text("plan.json")!;
const editUnit = (unit: "mm" | "cm" | "m") =>
  get().commitPlan(applyEdit(get().plan!, { type: "setPreferences", preferences: { lengthUnit: unit } }));
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const unitOnDisk = () =>
  (JSON.parse(plans()) as { preferences: { lengthUnit: string } }).preferences.lengthUnit;

beforeEach(async () => {
  vi.useFakeTimers();
  store = createSessionStore();
  dir = fakeDirectory();
  downloads = [];
  const folder = createDirectoryFolder(dir);
  project = await createProjectFromSample(folder);
  const storage = await folderStorage(dir, folder, (bytes, fileName) => downloads.push({ fileName, bytes }));
  get().openProject(project, { storage });
  stop = startAutosave(store);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe("autosave in folder mode", () => {
  it("writes plan.json about a second after an edit, not before", async () => {
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS - 100);
    expect(unitOnDisk()).toBe("mm");
    expect(isDirty(get())).toBe(true);
    await wait(200);
    expect(unitOnDisk()).toBe("cm");
    expect(isDirty(get())).toBe(false);
    expect(get().saveError).toBeNull();
  });

  it("restarts the wait with each edit, and writes only the last state", async () => {
    editUnit("cm");
    await wait(700);
    editUnit("m");
    await wait(700);
    expect(unitOnDisk()).toBe("mm");
    await wait(400);
    expect(unitOnDisk()).toBe("m");
  });

  it("never writes during a gesture's previews, only after it ends", async () => {
    get().beginGesture();
    get().previewPlan(applyEdit(get().plan!, { type: "setPreferences", preferences: { lengthUnit: "cm" } }));
    await wait(5 * AUTOSAVE_DELAY_MS);
    expect(unitOnDisk()).toBe("mm");
    get().endGesture();
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(unitOnDisk()).toBe("cm");
  });

  it("writes nothing when nothing changed, and nothing for a cancelled gesture", async () => {
    const before = await createDirectoryFolder(dir).lastModified("plan.json");
    get().beginGesture();
    get().previewPlan(applyEdit(get().plan!, { type: "setPreferences", preferences: { lengthUnit: "cm" } }));
    get().cancelGesture();
    await wait(3 * AUTOSAVE_DELAY_MS);
    expect(await createDirectoryFolder(dir).lastModified("plan.json")).toBe(before);
  });

  it("saves what was edited while a save was running", async () => {
    editUnit("cm");
    const saving = vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    editUnit("m");
    await saving;
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(unitOnDisk()).toBe("m");
    expect(isDirty(get())).toBe(false);
  });

  it("does not autosave a zip project", async () => {
    const other = createSessionStore();
    const quit = startAutosave(other);
    other.getState().openProject(project, { storage: { kind: "zip", flush: vi.fn(async () => {}) } });
    other
      .getState()
      .commitPlan(applyEdit(project.plan, { type: "setPreferences", preferences: { lengthUnit: "m" } }));
    await wait(3 * AUTOSAVE_DELAY_MS);
    expect(unitOnDisk()).toBe("mm");
    quit();
  });

  it("does not take its own write for a change on disk", async () => {
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    editUnit("m");
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(get().diskChanged).toBe(false);
    expect(unitOnDisk()).toBe("m");
  });

  it("does not take a Snapshot's plan.json write for a change on disk", async () => {
    expect(await get().takeSnapshot("v1")).toBeNull();
    expect(isDirty(get())).toBe(false);
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(get().diskChanged).toBe(false);
    expect(unitOnDisk()).toBe("cm");
  });
});

describe("plan.json changed behind the app's back", () => {
  const changeOnDisk = () =>
    dir.edit("plan.json", plans().replace('"lengthUnit": "mm"', '"lengthUnit": "m"'));

  it("stops autosave and asks, writing nothing", async () => {
    changeOnDisk();
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(get().diskChanged).toBe(true);
    expect(get().saveError).toBeNull();
    expect(unitOnDisk()).toBe("m");
    editUnit("mm");
    await wait(5 * AUTOSAVE_DELAY_MS);
    expect(unitOnDisk()).toBe("m");
  });

  it("reloads from disk on request: the disk's Plan replaces the Working state and the history", async () => {
    changeOnDisk();
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    await get().reloadFromDisk();
    expect(get().diskChanged).toBe(false);
    expect(get().plan!.preferences.lengthUnit).toBe("m");
    expect(get().canUndo).toBe(false);
    expect(isDirty(get())).toBe(false);
    // And autosave works again, without a false conflict.
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(get().diskChanged).toBe(false);
    expect(unitOnDisk()).toBe("cm");
  });

  it("overwrites the disk on 'keep mine'", async () => {
    changeOnDisk();
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    await get().keepMine();
    expect(get().diskChanged).toBe(false);
    expect(unitOnDisk()).toBe("cm");
    expect(isDirty(get())).toBe(false);
    editUnit("mm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(unitOnDisk()).toBe("mm");
  });

  it("also stops a Snapshot from overwriting it", async () => {
    changeOnDisk();
    expect(await get().takeSnapshot("v1")).toMatch(/changed on disk/);
    expect(get().diskChanged).toBe(true);
    expect(unitOnDisk()).toBe("m");
  });
});

describe("a write that fails", () => {
  const fail = () => (dir.failWrites = new DOMException("denied", "NotAllowedError"));

  it("says why, pauses autosave and keeps the edits in memory", async () => {
    fail();
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(get().saveError).toBe("Wirepath no longer has access to the folder");
    expect(isDirty(get())).toBe(true);
    const writes = vi.spyOn(project, "save");
    editUnit("m");
    await wait(5 * AUTOSAVE_DELAY_MS);
    expect(writes).not.toHaveBeenCalled();
    expect(get().plan!.preferences.lengthUnit).toBe("m");
    expect(unitOnDisk()).toBe("mm");
  });

  it("retries after asking for access again, and then resumes autosave", async () => {
    dir.permission = "prompt";
    fail();
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    dir.failWrites = null;
    await get().retrySave();
    expect(dir.requests).toBe(1);
    expect(get().saveError).toBeNull();
    expect(unitOnDisk()).toBe("cm");
    editUnit("m");
    await wait(AUTOSAVE_DELAY_MS + 50);
    expect(unitOnDisk()).toBe("m");
  });

  it("stays failed, with the reason, when access is refused", async () => {
    fail();
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    dir.permission = "denied";
    await get().retrySave();
    expect(get().saveError).toBe("Wirepath no longer has access to the folder");
    expect(unitOnDisk()).toBe("mm");
  });

  it("downloads a .zip with the current Plan and the files on disk", async () => {
    await get().takeSnapshot("v1");
    fail();
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 50);
    await get().downloadZip();
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.fileName).toBe("sample-house.zip");
    const { createZipFolder } = await import("../storage/zipFolder.ts");
    const reopened = await openProject(createZipFolder(downloads[0]!.bytes));
    expect(reopened.plan.preferences.lengthUnit).toBe("cm");
    expect(await reopened.listSnapshots()).toHaveLength(1);
  });
});

describe("the recent project in folder mode", () => {
  it("takes the new name once a renamed project is saved", async () => {
    const saved: RecentProject[] = [];
    const recent = {
      load: async () => saved.at(-1),
      save: async (r: RecentProject) => void saved.push(r),
      clear: async () => {},
    };
    const folder = createDirectoryFolder(dir);
    const storage = await folderStorage(dir, folder, () => {}, recent);
    get().openProject(await openProject(folder), { storage });

    get().commitPlan(applyEdit(get().plan!, { type: "setProjectName", name: "Lake cabin" }));
    await wait(AUTOSAVE_DELAY_MS + 100);
    expect(saved.at(-1)).toEqual({ handle: dir, projectName: "Lake cabin" });

    const count = saved.length;
    editUnit("cm");
    await wait(AUTOSAVE_DELAY_MS + 100);
    expect(saved).toHaveLength(count);
  });
});
