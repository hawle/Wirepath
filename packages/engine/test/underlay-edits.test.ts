import { describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  EditError,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

const sample = async () => deepFreeze((await createProjectFromSample(createMemoryFolder())).plan);

describe("Underlay edits", () => {
  it("changes the opacity and the placement of an Underlay and nothing else", async () => {
    const plan = await sample();

    const faded = applyEdit(plan, {
      type: "updateUnderlay",
      levelId: "level-1",
      changes: { opacity: 0.25 },
    });
    const moved = applyEdit(faded, {
      type: "updateUnderlay",
      levelId: "level-1",
      changes: { offset: { x: 100, y: -200 } },
    });

    expect(faded.underlays[0]).toEqual({ ...plan.underlays[0], opacity: 0.25 });
    expect(moved.underlays[0]).toEqual({ ...plan.underlays[0], opacity: 0.25, offset: { x: 100, y: -200 } });
    expect(moved.wallFaces).toBe(plan.wallFaces);
  });

  it("refuses an opacity outside 0 to 1 and a Level without an Underlay", async () => {
    const plan = await sample();
    expect(() =>
      applyEdit(plan, { type: "updateUnderlay", levelId: "level-1", changes: { opacity: 1.5 } }),
    ).toThrow(EditError);
    expect(() =>
      applyEdit(plan, { type: "updateUnderlay", levelId: "level-7", changes: { opacity: 0.5 } }),
    ).toThrow(new EditError("level level-7 does not exist"));
    const bare = applyEdit(plan, { type: "removeUnderlay", levelId: "level-1" });
    expect(() =>
      applyEdit(bare, { type: "updateUnderlay", levelId: "level-1", changes: { opacity: 0.5 } }),
    ).toThrow(new EditError("level level-1 has no Underlay"));
  });

  it("removes the Underlay and keeps everything traced on it", async () => {
    const plan = await sample();

    const next = applyEdit(plan, { type: "removeUnderlay", levelId: "level-1" });

    expect(next.underlays).toEqual([]);
    expect(next.wallFaces).toBe(plan.wallFaces);
    expect(next.spaces).toBe(plan.spaces);
  });

  it("sets and clears the check measurement", async () => {
    // The sample has one; clear it first, so clearing returns to a plan without.
    const plan = deepFreeze(
      applyEdit(await sample(), { type: "setCheckMeasurement", levelId: "level-1", measurement: null }),
    );
    const measurement = { pointA: { x: 10, y: 20 }, pointB: { x: 10, y: 120 }, realLengthMm: 2300 };

    const checked = applyEdit(plan, { type: "setCheckMeasurement", levelId: "level-1", measurement });
    const cleared = applyEdit(checked, {
      type: "setCheckMeasurement",
      levelId: "level-1",
      measurement: null,
    });

    expect(checked.underlays[0]!.checkMeasurement).toEqual(measurement);
    expect(cleared.underlays[0]).toEqual(plan.underlays[0]);
    expect("checkMeasurement" in cleared.underlays[0]!).toBe(false);
  });

  it("refuses a check measurement on a single spot", async () => {
    const plan = await sample();
    const spot = { x: 5, y: 5 };
    expect(() =>
      applyEdit(plan, {
        type: "setCheckMeasurement",
        levelId: "level-1",
        measurement: { pointA: spot, pointB: spot, realLengthMm: 1000 },
      }),
    ).toThrow(new EditError("check measurement points A and B are at the same spot"));
  });
});

describe("Project image files", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

  it("stores an image in the project folder and reads it back", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "House" });

    await project.storeImage({ name: "ground.png", bytes: png });

    expect(await project.readImage("ground.png")).toEqual(png);
    expect(await folder.read("ground.png")).toEqual(png);
    expect(await project.readImage("missing.png")).toBeUndefined();
  });

  it("refuses an image name outside the project folder, and plan.json", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });

    await expect(project.storeImage({ name: "../x.png", bytes: png })).rejects.toThrow(EditError);
    await expect(project.storeImage({ name: "plan.json", bytes: png })).rejects.toThrow(EditError);
    await expect(project.storeImage({ name: "snapshots/a.png", bytes: png })).rejects.toThrow(EditError);
  });
});
