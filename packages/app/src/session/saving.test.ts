import { applyEdit, createProjectFromSample, openProject, type Project } from "@wirepath/engine";
import { beforeEach, describe, expect, it } from "vitest";
import { zipStorage } from "../storage/mode.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { createSessionStore, isDirty } from "./store.ts";

let store: ReturnType<typeof createSessionStore>;
let downloads: { fileName: string; bytes: Uint8Array }[];
let project: Project;
let folder: ReturnType<typeof createZipFolder>;

beforeEach(async () => {
  store = createSessionStore();
  downloads = [];
  folder = createZipFolder();
  project = await createProjectFromSample(folder);
  store.getState().openProject(project, {
    storage: zipStorage(folder, (bytes, fileName) => downloads.push({ fileName, bytes })),
  });
});

const get = () => store.getState();
const editUnit = (unit: "mm" | "cm" | "m") =>
  get().commitPlan(applyEdit(get().plan!, { type: "setPreferences", preferences: { lengthUnit: unit } }));

describe("saving a zip project", () => {
  it("starts clean, is dirty after an edit and clean again after a save", async () => {
    expect(isDirty(get())).toBe(false);
    editUnit("cm");
    expect(isDirty(get())).toBe(true);
    await get().saveProject();
    expect(isDirty(get())).toBe(false);
  });

  it("downloads a .zip named after the project that holds the edit", async () => {
    editUnit("cm");
    await get().saveProject();
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.fileName).toBe("sample-house.zip");
    const reopened = await openProject(createZipFolder(downloads[0]!.bytes));
    expect(reopened.plan.preferences.lengthUnit).toBe("cm");
  });

  it("saves the top of the undo stack: undone work is not in the file", async () => {
    editUnit("cm");
    editUnit("m");
    get().undo();
    await get().saveProject();
    const reopened = await openProject(createZipFolder(downloads[0]!.bytes));
    expect(reopened.plan.preferences.lengthUnit).toBe("cm");
    expect(project.plan.preferences.lengthUnit).toBe("cm");
  });

  it("is dirty again when the work changes after a save", async () => {
    editUnit("cm");
    await get().saveProject();
    editUnit("m");
    expect(isDirty(get())).toBe(true);
  });

  it("stays dirty and says why when the save fails", async () => {
    const failing = createSessionStore();
    failing.getState().openProject(project, {
      storage: {
        kind: "zip",
        flush: async () => {
          throw new Error("disk full");
        },
      },
    });
    failing
      .getState()
      .commitPlan(applyEdit(project.plan, { type: "setPreferences", preferences: { lengthUnit: "m" } }));
    await failing.getState().saveProject();
    expect(isDirty(failing.getState())).toBe(true);
    expect(failing.getState().saveError).toBe("disk full");
  });

  it("clears the error once a save works", async () => {
    const calls: number[] = [];
    const flaky = createSessionStore();
    flaky.getState().openProject(project, {
      storage: {
        kind: "zip",
        flush: async () => {
          calls.push(1);
          if (calls.length === 1) throw new Error("no");
        },
      },
    });
    await flaky.getState().saveProject();
    expect(flaky.getState().saveError).toBe("no");
    await flaky.getState().saveProject();
    expect(flaky.getState().saveError).toBeNull();
  });

  it("opens a project as unsaved when asked to, until it is downloaded", async () => {
    store.getState().openProject(project, { storage: zipStorage(folder, () => {}), unsaved: true });
    expect(isDirty(get())).toBe(true);
    await get().saveProject();
    expect(isDirty(get())).toBe(false);
  });

  it("closing the project forgets the storage and the notice", () => {
    store.getState().openProject(project, { notice: "notice.upgraded" });
    expect(get().notice).toBe("notice.upgraded");
    get().dismissNotice();
    expect(get().notice).toBeNull();
    get().closeProject();
    expect(get().storage).toBeNull();
  });
});
