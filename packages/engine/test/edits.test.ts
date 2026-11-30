import { describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  derive,
  EditError,
  openProject,
  restorePlan,
  type Plan,
  type Roof,
  wallId,
} from "../src/index.ts";
import { clock, deepFreeze, openMilestone1Sample, planErrors } from "./helpers.ts";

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

  it("applies a batch as one edit: all of its parts, or none when one is refused", async () => {
    const plan = await emptyPlan();
    const both = applyEdit(plan, {
      type: "batch",
      edits: [
        { type: "addLevel", level: groundFloor },
        { type: "batch", edits: [{ type: "setPreferences", preferences: { lengthUnit: "m" } }] },
      ],
    });
    expect([both.levels.length, both.preferences.lengthUnit]).toEqual([1, "m"]);

    let result: Plan = plan;
    expect(() => {
      result = applyEdit(plan, {
        type: "batch",
        edits: [
          { type: "addLevel", level: groundFloor },
          { type: "removeLevel", levelId: "level-9" },
        ],
      });
    }).toThrow(new EditError("level level-9 does not exist"));
    expect(result).toBe(plan);
    expect(plan.levels).toEqual([]);
  });

  it("refuses an edit of an unknown type", async () => {
    const plan = await emptyPlan();
    expect(() => applyEdit(plan, { type: "paintWalls" } as never)).toThrow(
      new EditError("unknown edit type: paintWalls"),
    );
  });
});

describe("Level edits", () => {
  it("removes a Level with everything on it, and what hangs off that, leaving a valid plan", async () => {
    // The shipped sample holds no Circuits, Cables or Routes; the Milestone 1 sample (the frozen v1
    // file, upgraded on open) does, and they must survive the Level's removal.
    const folder = createMemoryFolder();
    const sample = await openMilestone1Sample(folder);
    const upper = sample.addLevel({ ...groundFloor, name: "Upper", elevationMm: 3000 });
    const wall = { thicknessMm: 300, heightMm: 2700, material: "brick", pinned: true };
    sample.setPlan({
      ...sample.plan,
      walls: [
        { ...wall, id: wallId(["wall-face-1"]), faceIds: ["wall-face-1"], spans: [{ fromMm: 0, toMm: 500 }] },
        {
          ...wall,
          id: wallId(["wall-face-2", "wall-face-3"]),
          faceIds: ["wall-face-2", "wall-face-3"],
          spans: [
            { fromMm: 0, toMm: 500 },
            { fromMm: 0, toMm: 500 },
          ],
        },
      ],
    });

    sample.removeLevel("level-1");

    const { plan } = sample;
    expect(plan.levels.map((l) => l.id)).toEqual([upper]);
    expect(plan.spaces).toEqual([
      { id: "space-12", levelId: upper, kind: "outdoor", roomType: "outdoor", name: "Outdoor" },
    ]);
    for (const collection of [
      "underlays",
      "wallFaces",
      "walls",
      "openings",
      "devices",
      "boxes",
      "cables",
      "routes",
      "segments",
    ] as const) {
      expect(plan[collection], collection).toEqual([]);
    }
    // The Attic areas had moved up to the new top Level when it was added, so they stay.
    expect(plan.atticAreas.length).toBeGreaterThan(0);
    expect(plan.atticAreas.every((a) => a.levelId === upper)).toBe(true);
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
    // The roof and Attic areas moved up with the new top Level, and go with it.
    expect(next.levels).toEqual(plan.levels.map(({ roof: _roof, ...level }) => level));
    expect(next.atticAreas).toEqual([]);
    for (const collection of ["wallFaces", "openings", "devices", "cables", "circuits"] as const) {
      expect(next[collection], collection).toBe(plan[collection]);
    }
  });

  describe("adding a Level above the top Level", () => {
    const roof: Roof = { kind: "gable", pitchDegrees: 35, kneeWallMm: 600, eaveWallFaceIds: ["wall-face-1"] };
    const area = (id: string, levelId: string) => ({
      id,
      levelId,
      kind: "trunk" as const,
      polygon: [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
      ],
    });
    const house = async (): Promise<Plan> => {
      const plan = applyEdit(await emptyPlan(), { type: "addLevel", level: groundFloor });
      return deepFreeze({
        ...plan,
        levels: plan.levels.map((l) => ({ ...l, roof })),
        atticAreas: [area("attic-area-1", "level-1"), area("attic-area-2", "level-1")],
      });
    };

    it("moves the roof and the attic areas up to the new top Level and clears its Eave faces", async () => {
      const plan = await house();
      const next = applyEdit(plan, {
        type: "addLevel",
        level: { name: "Upper", elevationMm: 2700, ceilingHeightMm: 2500 },
      });

      const [ground, upper] = next.levels;
      expect(ground!.roof).toBeUndefined();
      expect(upper!.roof).toEqual({ ...roof, eaveWallFaceIds: [] });
      expect(next.atticAreas.map((a) => [a.id, a.levelId])).toEqual([
        ["attic-area-1", "level-2"],
        ["attic-area-2", "level-2"],
      ]);
      expect(next.atticAreas[0]!.polygon).toBe(plan.atticAreas[0]!.polygon);
    });

    it("leaves the roof and attic areas alone when the new Level is not above the top one", async () => {
      const plan = await house();
      const next = applyEdit(plan, {
        type: "addLevel",
        level: { name: "Cellar", elevationMm: -2700, ceilingHeightMm: 2500 },
      });
      expect(next.levels[0]!.roof).toEqual(roof);
      expect(next.levels[1]!.roof).toBeUndefined();
      expect(next.atticAreas).toBe(plan.atticAreas);
    });

    it("leaves things alone when the top Level has no roof", async () => {
      const plan = applyEdit(await emptyPlan(), { type: "addLevel", level: groundFloor });
      const next = applyEdit(plan, {
        type: "addLevel",
        level: { name: "Upper", elevationMm: 2700, ceilingHeightMm: 2500 },
      });
      expect(next.levels.map((l) => l.roof)).toEqual([undefined, undefined]);
    });
  });

  describe("updating a Level", () => {
    const twoLevels = async (): Promise<Plan> =>
      deepFreeze(
        applyEdit(applyEdit(await emptyPlan(), { type: "addLevel", level: groundFloor }), {
          type: "addLevel",
          level: { name: "Upper", elevationMm: 2700, ceilingHeightMm: 2500 },
        }),
      );

    it("changes the named fields and keeps the rest", async () => {
      const plan = await twoLevels();
      const next = applyEdit(plan, {
        type: "updateLevel",
        levelId: "level-2",
        changes: { name: "First floor", ceilingHeightMm: 2400 },
      });
      expect(next.levels[1]).toEqual({ ...plan.levels[1], name: "First floor", ceilingHeightMm: 2400 });
      expect(next.levels[0]).toBe(plan.levels[0]);
      expect(next.spaces).toBe(plan.spaces);
    });

    it("refuses a missing Level and values the Level does not allow", async () => {
      const plan = await twoLevels();
      expect(() =>
        applyEdit(plan, { type: "updateLevel", levelId: "level-9", changes: { name: "x" } }),
      ).toThrow(new EditError("level level-9 does not exist"));
      expect(() =>
        applyEdit(plan, { type: "updateLevel", levelId: "level-1", changes: { ceilingHeightMm: 0 } }),
      ).toThrow(EditError);
      expect(() =>
        applyEdit(plan, { type: "updateLevel", levelId: "level-1", changes: { elevationMm: 10.5 } }),
      ).toThrow(EditError);
    });

    it("moves the roof and Attic areas when a raised elevation makes another Level the top one", async () => {
      const roof: Roof = { kind: "flat", pitchDegrees: 0, kneeWallMm: 900, eaveWallFaceIds: ["wall-face-4"] };
      const base = await twoLevels();
      const triangle = [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ];
      const plan = deepFreeze({
        ...base,
        levels: base.levels.map((l) => (l.id === "level-2" ? { ...l, roof } : l)),
        atticAreas: [{ id: "attic-area-1", levelId: "level-2", kind: "avoid" as const, polygon: triangle }],
      });

      const next = applyEdit(plan, {
        type: "updateLevel",
        levelId: "level-1",
        changes: { elevationMm: 5000 },
      });

      expect(next.levels[1]!.roof).toBeUndefined();
      expect(next.levels[0]!.roof).toEqual({ ...roof, eaveWallFaceIds: [] });
      expect(next.atticAreas[0]!.levelId).toBe("level-1");
    });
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

describe("project name", () => {
  it("renames the project, trimmed", async () => {
    const plan = await emptyPlan();
    expect(applyEdit(plan, { type: "setProjectName", name: "  Cabin  " }).name).toBe("Cabin");
  });

  it("refuses an empty name", async () => {
    const plan = await emptyPlan();
    expect(() => applyEdit(plan, { type: "setProjectName", name: "   " })).toThrow(EditError);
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
    expect(next.spaces.filter((s) => s.id !== "space-2")).toEqual(
      plan.spaces.filter((s) => s.id !== "space-2"),
    );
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

describe("setPlan and undo", () => {
  it("replaces the Working state with an edited Plan, which save writes", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "House" });
    const edited = applyEdit(project.plan, { type: "addLevel", level: groundFloor });

    project.setPlan(edited);

    expect(project.plan).toBe(edited);
    await project.save();
    expect((await openProject(folder)).plan.levels.map((l) => l.id)).toEqual(["level-1"]);
  });

  it("refuses a Plan whose ID counters are lower than the current ones", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    const before = project.plan;
    project.addLevel(groundFloor);
    const current = project.plan;

    const errors = await planErrors(Promise.resolve().then(() => project.setPlan(before)));

    expect(errors).toEqual([
      "counters.level: 0 is lower than the current 1",
      "counters.space: 0 is lower than the current 1",
    ]);
    expect(project.plan).toBe(current);
  });

  it("refuses an invalid Plan", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    const calibration = { pointA: { x: 0, y: 0 }, pointB: { x: 100, y: 0 }, realLengthMm: 1000 };
    const underlay = { levelId: "level-4", file: "a.png", calibration, offset: { x: 0, y: 0 }, opacity: 1 };
    const broken = { ...project.plan, underlays: [underlay] };
    expect(await planErrors(Promise.resolve().then(() => project.setPlan(broken)))).toEqual([
      "underlays[0].levelId: level-4 does not exist",
    ]);
  });

  it("undoes to an older Plan without lowering the ID counters, so IDs are never reused", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    const older = applyEdit(project.plan, { type: "addLevel", level: groundFloor });
    const later = applyEdit(older, { type: "addLevel", level: { ...groundFloor, name: "Upper" } });
    project.setPlan(later);

    const undone = restorePlan(project.plan, older);
    project.setPlan(undone);

    expect(project.plan.levels.map((l) => l.id)).toEqual(["level-1"]);
    expect(project.plan.counters).toEqual(later.counters);
    expect(project.addLevel(groundFloor)).toBe("level-3");
  });

  it("redoes to the later Plan itself when its counters are already the highest", async () => {
    const plan = await emptyPlan();
    const later = applyEdit(plan, { type: "addLevel", level: groundFloor });
    const undone = restorePlan(later, plan);
    expect(restorePlan(undone, later)).toBe(later);
  });

  it("keeps the Snapshot the Working state came from when undoing past a Snapshot", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House", now: clock() });
    const older = project.plan;
    project.setPlan(applyEdit(older, { type: "addLevel", level: groundFloor }));
    await project.createSnapshot("one level");

    project.setPlan(restorePlan(project.plan, older));

    expect(project.plan.levels).toEqual([]);
    expect(project.plan.lastSnapshotId).toBe("snap-1");
    expect(await project.createSnapshot("empty again")).toBe("snap-2");
    expect((await project.listSnapshots()).map((s) => s.parentId)).toEqual([null, "snap-1"]);
  });
});

describe("derive", () => {
  it("returns the same Derived for the same Plan value and recomputes for a new one", async () => {
    const plan = (await createProjectFromSample(createMemoryFolder())).plan;
    const derived = derive(plan);

    expect(derive(plan)).toBe(derived);
    const edited = applyEdit(plan, { type: "setPreferences", preferences: { lengthUnit: "cm" } });
    expect(derive(edited)).not.toBe(derived);
    expect(derive(edited)).toBe(derive(edited));
    expect(derive(structuredClone(plan))).not.toBe(derived);
  });
});
