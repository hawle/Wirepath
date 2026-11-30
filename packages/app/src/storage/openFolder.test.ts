import { SCHEMA_VERSION } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import sampleV1 from "../../../engine/test/fixtures/sample-v1.json?raw";
import { fakeDirectory } from "../test/fakeDirectory.ts";
import type { FolderStorage } from "./mode.ts";
import { openFolderProject } from "./openFolder.ts";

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
