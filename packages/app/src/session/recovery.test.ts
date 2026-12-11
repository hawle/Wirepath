import { applyEdit, createProjectFromSample, type Project } from "@wirepath/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDirectoryFolder } from "../storage/directoryFolder.ts";
import { folderStorage } from "../storage/folderStorage.ts";
import { zipStorage } from "../storage/mode.ts";
import type { Recovery, RecoveryStore } from "../storage/recovery.ts";
import { createZipFolder } from "../storage/zipFolder.ts";
import { fakeDirectory } from "../test/fakeDirectory.ts";
import { startAutosave } from "./autosave.ts";
import { RECOVERY_DELAY_MS, startRecovery } from "./recovery.ts";
import { createSessionStore } from "./store.ts";

function memory(): RecoveryStore & { copy: Recovery | undefined } {
  const m = {
    copy: undefined as Recovery | undefined,
    load: async () => m.copy,
    save: async (r: Recovery) => void (m.copy = r),
    clear: async () => void (m.copy = undefined),
  };
  return m;
}

let store: ReturnType<typeof createSessionStore>;
let recovery: ReturnType<typeof memory>;
let project: Project;
let stop: () => void;
const get = () => store.getState();
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const edit = (unit: "mm" | "cm" | "m") =>
  get().commitPlan(applyEdit(get().plan!, { type: "setPreferences", preferences: { lengthUnit: unit } }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
  store = createSessionStore();
  recovery = memory();
  stop = startRecovery(store, recovery);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe("the recovery copy of a zip project", () => {
  let folder: ReturnType<typeof createZipFolder>;
  beforeEach(async () => {
    folder = createZipFolder();
    project = await createProjectFromSample(folder);
    get().openProject(project, { storage: zipStorage(folder) });
  });

  it("is not made for a project without changes", async () => {
    await wait(5 * RECOVERY_DELAY_MS);
    expect(recovery.copy).toBeUndefined();
  });

  it("is written after a finished change, with the edit, the project name and the time", async () => {
    edit("cm");
    await wait(RECOVERY_DELAY_MS - 100);
    expect(recovery.copy).toBeUndefined();
    await wait(200);
    expect(recovery.copy?.projectName).toBe(get().plan!.name);
    expect(recovery.copy?.savedAt).toBe(new Date("2026-12-11T10:00:00Z").getTime() + RECOVERY_DELAY_MS);
    const source = recovery.copy!.source;
    expect(source.kind).toBe("zip");
    if (source.kind !== "zip") return;
    const plan = JSON.parse(
      new TextDecoder().decode(await createZipFolder(source.zip).read("plan.json")),
    ) as {
      preferences: { lengthUnit: string };
    };
    expect(plan.preferences.lengthUnit).toBe("cm");
  });

  it("waits while a gesture is open", async () => {
    get().beginGesture();
    get().previewPlan(applyEdit(get().plan!, { type: "setPreferences", preferences: { lengthUnit: "cm" } }));
    await wait(5 * RECOVERY_DELAY_MS);
    expect(recovery.copy).toBeUndefined();
  });

  it("is removed once the project is saved", async () => {
    edit("cm");
    await wait(RECOVERY_DELAY_MS + 50);
    expect(recovery.copy).toBeDefined();
    await get().saveProject();
    await wait(10);
    expect(recovery.copy).toBeUndefined();
  });

  it("leaves an older copy alone when another project is opened clean", async () => {
    stop();
    recovery.copy = { projectName: "old", savedAt: 1, source: { kind: "zip", zip: new Uint8Array() } };
    stop = startRecovery(store, recovery);
    get().openProject(project, { storage: zipStorage(folder) });
    await wait(5 * RECOVERY_DELAY_MS);
    expect(recovery.copy?.projectName).toBe("old");
  });
});

describe("the recovery copy of a folder project", () => {
  it("is kept until autosave has written the folder, then removed", async () => {
    const dir = fakeDirectory("house");
    const folder = createDirectoryFolder(dir);
    project = await createProjectFromSample(folder);
    get().openProject(project, { storage: await folderStorage(dir, folder) });
    const quitAutosave = startAutosave(store, 5 * RECOVERY_DELAY_MS);
    edit("cm");
    await wait(RECOVERY_DELAY_MS + 50);
    const source = recovery.copy?.source;
    expect(source?.kind).toBe("folder");
    if (source?.kind === "folder") expect(source.handle).toBe(dir);
    await wait(6 * RECOVERY_DELAY_MS);
    expect(recovery.copy).toBeUndefined();
    quitAutosave();
  });
});
