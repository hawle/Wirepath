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

describe("Underlay edits", () => {
  const calibration = { pointA: { x: 0, y: 0 }, pointB: { x: 100, y: 0 }, realLengthMm: 1000 };
  const underlay = (levelId: string, file: string) => ({
    levelId,
    file,
    calibration,
    offset: { x: 0, y: 0 },
    opacity: 0.5,
  });

  it("sets a Level's Underlay, replacing the one it had", async () => {
    const plan = applyEdit(await emptyPlan(), {
      type: "batch",
      edits: [
        { type: "addLevel", level: groundFloor },
        { type: "addLevel", level: { ...groundFloor, elevationMm: 3000 } },
        { type: "setUnderlay", underlay: underlay("level-1", "a.png") },
        { type: "setUnderlay", underlay: underlay("level-2", "b.png") },
      ],
    });

    const next = applyEdit(plan, { type: "setUnderlay", underlay: underlay("level-1", "c.png") });

    expect(next.underlays.map((u) => [u.levelId, u.file]).sort()).toEqual([
      ["level-1", "c.png"],
      ["level-2", "b.png"],
    ]);
  });

  it("refuses an Underlay for a missing Level or with a file outside the project folder", async () => {
    const plan = applyEdit(await emptyPlan(), { type: "addLevel", level: groundFloor });
    expect(() => applyEdit(plan, { type: "setUnderlay", underlay: underlay("level-9", "a.png") })).toThrow(
      new EditError("level level-9 does not exist"),
    );
    expect(() => applyEdit(plan, { type: "setUnderlay", underlay: underlay("level-1", "../a.png") })).toThrow(
      EditError,
    );
  });
});

describe("project preferences", () => {
  it("sets the given preferences and keeps the others", async () => {
    const plan = await emptyPlan();
    const next = applyEdit(plan, { type: "setPreferences", preferences: { lengthUnit: "cm" } });
    expect(next.preferences).toEqual({ ...plan.preferences, lengthUnit: "cm" });
    expect(() =>
      applyEdit(plan, { type: "setPreferences", preferences: { lengthUnit: "inch" as "cm" } }),
    ).toThrow(EditError);
  });
});

describe("room type and name", () => {
  it("sets a room's type and name", async () => {
    const plan = deepFreeze((await createProjectFromSample(createMemoryFolder())).plan);
    const next = applyEdit(plan, {
      type: "setRoomTypeAndName",
      spaceId: "space-2",
      roomType: "office",
      name: "Study",
    });
    expect(next.spaces.find((s) => s.id === "space-2")).toMatchObject({ roomType: "office", name: "Study" });
    expect(next.spaces.filter((s) => s.id !== "space-2")).toEqual(plan.spaces.filter((s) => s.id !== "space-2"));
  });

  it("renames the Outdoor area but keeps its room type", async () => {
    const plan = applyEdit(await emptyPlan(), { type: "addLevel", level: groundFloor });
    const renamed = applyEdit(plan, {
      type: "setRoomTypeAndName",
      spaceId: "space-1",
      roomType: "outdoor",
      name: "Garden",
    });
    expect(renamed.spaces[0]).toMatchObject({ kind: "outdoor", roomType: "outdoor", name: "Garden" });
    expect(() =>
      applyEdit(plan, { type: "setRoomTypeAndName", spaceId: "space-1", roomType: "garage", name: "x" }),
    ).toThrow(new EditError("the Outdoor area space-1 keeps the room type outdoor"));
    expect(() =>
      applyEdit(plan, { type: "setRoomTypeAndName", spaceId: "space-9", roomType: "garage", name: "x" }),
    ).toThrow(new EditError("space space-9 does not exist"));
  });
});

describe("catalog edits", () => {
  it("replaces the catalog, and refuses one that drops a type the plan still uses", async () => {
    const plan = deepFreeze((await createProjectFromSample(createMemoryFolder())).plan);
    const catalog = {
      ...plan.catalog,
      cableTypes: plan.catalog.cableTypes.map((c) => ({ ...c, outerDiameterMm: 12 })),
    };

    const next = applyEdit(plan, { type: "setCatalog", catalog });

    expect(next.catalog.cableTypes.every((c) => c.outerDiameterMm === 12)).toBe(true);
    expect(next.devices).toBe(plan.devices);
    const socketType = plan.devices.find((d) => d.mount === "wall")!.type;
    expect(() =>
      applyEdit(plan, {
        type: "setCatalog",
        catalog: { ...catalog, deviceTypes: catalog.deviceTypes.filter((t) => t.id !== socketType) },
      }),
    ).toThrow(new RegExp(`device type ${socketType} is still used by device-\\d+`));
    expect(() => applyEdit(plan, { type: "setCatalog", catalog: { ...catalog, openingTypes: [] } })).toThrow(
      /opening type .* is still used by opening-\d+/,
    );
  });
});
