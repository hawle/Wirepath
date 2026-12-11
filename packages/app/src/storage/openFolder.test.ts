import { SCHEMA_VERSION, createProjectFromSample } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import sampleV1 from "../../../engine/test/fixtures/sample-v1.json?raw";
import { fakeDirectory } from "../test/fakeDirectory.ts";
import type { FolderStorage } from "./mode.ts";
import { FolderNotEmptyError, moveZipProjectToFolder, openFolderProject } from "./openFolder.ts";
import { createZipFolder } from "./zipFolder.ts";

describe("opening a folder project", () => {
  it("upgrades an older plan.json, keeping the original as a Snapshot, and counts it as saved", async () => {
    const dir = fakeDirectory();
    dir.edit("plan.json", sampleV1);
    const { project, storage, upgraded } = await openFolderProject(dir);
    expect(upgraded).toBe(true);
    expect(JSON.parse(dir.text("plan.json")!).schemaVersion).toBe(SCHEMA_VERSION);
    expect(await project.listSnapshots()).toHaveLength(1);
    // The upgrade write is the app's own: no false "changed on disk".
    await expect((storage as FolderStorage).beforeSave()).resolves.toBeUndefined();
  });

  it("opens a current project untouched", async () => {
    const dir = fakeDirectory();
    dir.edit("plan.json", JSON.stringify(JSON.parse(sampleV1), null, 2));
    const { upgraded } = await openFolderProject(dir);
    expect(upgraded).toBe(true);
    const before = dir.text("plan.json");
    const again = await openFolderProject(dir);
    expect(again.upgraded).toBe(false);
    expect(dir.text("plan.json")).toBe(before);
  });
});

describe("moving a zip project to a folder", () => {
  const zipProject = async () => {
    const zip = createZipFolder();
    const project = await createProjectFromSample(zip);
    return { project, zip };
  };

  it("copies every file, opens from the folder and keeps the Plan", async () => {
    const { project, zip } = await zipProject();
    const plan = project.plan;
    const dir = fakeDirectory("empty");
    const moved = await moveZipProjectToFolder(dir, zip, project, plan);
    expect(dir.paths().sort()).toEqual((await zip.list("")).sort());
    expect(dir.paths().length).toBeGreaterThan(1);
    expect(moved.project.plan).toEqual(plan);
    expect(moved.storage.kind).toBe("folder");
    await expect(moved.storage.beforeSave()).resolves.toBeUndefined();
  });

  it("writes the unsaved Plan on screen", async () => {
    const { project, zip } = await zipProject();
    const plan = { ...project.plan, name: "Renamed" };
    const dir = fakeDirectory();
    await moveZipProjectToFolder(dir, zip, project, plan);
    expect(JSON.parse(dir.text("plan.json")!).name).toBe("Renamed");
  });

  it("refuses a folder with files and writes nothing", async () => {
    const { project, zip } = await zipProject();
    const dir = fakeDirectory();
    dir.edit("notes.txt", "x");
    await expect(moveZipProjectToFolder(dir, zip, project, project.plan)).rejects.toBeInstanceOf(
      FolderNotEmptyError,
    );
    expect(dir.paths()).toEqual(["notes.txt"]);
  });

  it("ignores hidden files in the folder", async () => {
    const { project, zip } = await zipProject();
    const dir = fakeDirectory();
    dir.edit(".DS_Store", "x");
    await moveZipProjectToFolder(dir, zip, project, project.plan);
    expect(dir.text("plan.json")).toBeDefined();
  });
});
