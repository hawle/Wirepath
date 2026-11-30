import { describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  EditError,
  openProject,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

const groundFloor = { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 };

/** A frozen, empty plan: any edit that mutates its input throws. */
const emptyPlan = async (): Promise<Plan> =>
  deepFreeze((await createProject(createMemoryFolder(), { name: "House" })).plan);

describe("applyEdit", () => {
  it("returns a new Plan, leaves the input untouched and shares the unchanged parts", async () => {
    const plan = await emptyPlan();
    const before = structuredClone(plan);

    const next = applyEdit(plan, { type: "addLevel", level: groundFloor });

    expect(plan).toEqual(before);
    expect(next).not.toBe(plan);
    expect(next.levels.map((l) => l.id)).toEqual(["level-1"]);
    expect(next.wallFaces).toBe(plan.wallFaces);
    expect(next.catalog).toBe(plan.catalog);
    expect(next.ruleSet).toBe(plan.ruleSet);
  });
});

describe("Level edits", () => {
  it("removes a Level with everything on it, and what hangs off that, leaving a valid plan", async () => {
    const folder = createMemoryFolder();
    const sample = await createProjectFromSample(folder);
    const upper = sample.addLevel({ ...groundFloor, name: "Upper", elevationMm: 3000 });

    sample.removeLevel("level-1");

    const { plan } = sample;
    expect(plan.levels.map((l) => l.id)).toEqual([upper]);
    expect(plan.spaces).toEqual([
      { id: "space-12", levelId: upper, kind: "outdoor", roomType: "outdoor", name: "Outdoor" },
    ]);
    for (const collection of [
      "underlays",
      "wallFaces",
      "openings",
      "atticAreas",
      "devices",
      "boxes",
      "cables",
      "routes",
      "segments",
    ] as const) {
      expect(plan[collection], collection).toEqual([]);
    }
    // Circuits and Switched outputs are not on a Level: they stay, without the removed devices.
    expect(plan.circuits).toHaveLength(13);
    expect(plan.circuits.flatMap((c) => [...c.deviceIds, ...c.pinnedDeviceIds])).toEqual([]);
    expect(plan.switchedOutputs.flatMap((o) => [...o.lightIds, ...o.switchIds])).toEqual([]);
    await sample.save();
    expect((await openProject(folder)).plan.levels.map((l) => l.id)).toEqual([upper]);
  });

  it("leaves the other Levels' objects alone when removing a Level", async () => {
    const plan = deepFreeze((await createProjectFromSample(createMemoryFolder())).plan);
    const withUpper = applyEdit(plan, {
      type: "addLevel",
      level: { ...groundFloor, name: "Upper", elevationMm: 3000 },
    });

    const next = applyEdit(withUpper, { type: "removeLevel", levelId: "level-2" });

    expect(next.spaces).toEqual(plan.spaces);
    expect(next.levels).toEqual(plan.levels);
    for (const collection of ["wallFaces", "openings", "devices", "cables", "circuits"] as const) {
      expect(next[collection], collection).toBe(plan[collection]);
    }
  });

  it("refuses to remove a Level that does not exist", async () => {
    const plan = await emptyPlan();
    expect(() => applyEdit(plan, { type: "removeLevel", levelId: "level-7" })).toThrow(
      new EditError("level level-7 does not exist"),
    );
  });
});
