import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_BOM_SETTINGS,
  PlanVersionError,
  createMemoryFolder,
  createProject,
  derive,
  openProject,
  SCHEMA_VERSION,
  type Folder,
} from "../src/index.ts";
import { clock, enc, text } from "./helpers.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

/**
 * The Milestone 1 sample project's plan.json (schema version 1) as Wirepath shipped it, except its
 * routing tier, which is edited to the Milestone 4 shapes (no migration before 1.0.0: Route legs of
 * kind trunk and crossing are dropped, Switched outputs name switch gangs).
 */
const sampleV1 = fixture("sample-v1.json");
const v1 = (): any => JSON.parse(sampleV1);

const folderWith = async (files: Record<string, string>): Promise<Folder> => {
  const folder = createMemoryFolder();
  for (const [path, text] of Object.entries(files)) await folder.write(path, enc.encode(text));
  return folder;
};
const open = (folder: Folder) => openProject(folder, { now: clock() });
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

describe("schema migrations", () => {
  it("opens a v1 plan as v3 in memory and touches no file until the first save", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    expect(project.plan.schemaVersion).toBe(3);
    expect(project.plan.name).toBe("Sample house");
    expect(await text(folder, "plan.json")).toBe(sampleV1);
    expect(await folder.list("snapshots/")).toEqual([]);
  });

  it("keeps the original as 'Before upgrade to schema v3' on the first save only", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    await project.save();
    expect(await project.listSnapshots()).toEqual([
      {
        id: "snap-1",
        name: "Before upgrade to schema v3",
        parentId: null,
        createdAt: "2026-11-29T12:00:00.000Z",
      },
    ]);
    const [path] = (await folder.list("snapshots/")) as [string];
    expect(JSON.parse(await text(folder, path)).plan).toEqual(v1());
    expect(JSON.parse(await text(folder, "plan.json")).schemaVersion).toBe(3);
    expect(project.plan.lastSnapshotId).toBe("snap-1");

    await project.save();
    expect(await folder.list("snapshots/")).toEqual([path]);
    const reopened = await open(folder);
    await reopened.save();
    expect(await folder.list("snapshots/")).toEqual([path]);
  });

  it("the upgrade Snapshot can be restored, migrating it in memory", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    await project.save();
    project.addLevel({ name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 });
    await project.restoreSnapshot("snap-1");
    expect(project.plan.levels.map((l) => l.id)).toEqual(["level-1"]);
    expect(project.plan.schemaVersion).toBe(3);
    expect(project.plan.counters.level).toBe(2);
  });

  it("puts the upgrade Snapshot before a user Snapshot created first", async () => {
    const folder = await folderWith({ "plan.json": sampleV1 });
    const project = await open(folder);
    await project.createSnapshot("mine");
    expect((await project.listSnapshots()).map((s) => [s.id, s.name, s.parentId])).toEqual([
      ["snap-1", "Before upgrade to schema v3", null],
      ["snap-2", "mine", "snap-1"],
    ]);
  });

  it("continues an old plan's Snapshot tree and leaves old Snapshot files byte-identical", async () => {
    const plan = { ...v1(), counters: { ...v1().counters, snap: 1 }, lastSnapshotId: "snap-1" };
    const old = json({
      id: "snap-1",
      name: "Early idea",
      parentId: null,
      createdAt: "2026-01-01T10:00:00.000Z",
      plan: { ...v1(), name: "Early house", counters: { ...v1().counters, snap: 1 } },
    });
    const folder = await folderWith({ "plan.json": json(plan), "snapshots/snap-1-early-idea.json": old });
    const project = await open(folder);
    await project.save();
    expect((await project.listSnapshots()).map((s) => [s.id, s.parentId])).toEqual([
      ["snap-1", null],
      ["snap-2", "snap-1"],
    ]);
    await project.restoreSnapshot("snap-1");
    expect(project.plan.name).toBe("Early house");
    expect(project.plan.lastSnapshotId).toBe("snap-1");
    expect(await text(folder, "snapshots/snap-1-early-idea.json")).toBe(old);
  });

  it("refuses a newer plan, naming both versions", async () => {
    const folder = await folderWith({ "plan.json": fixture("plan-v7.json") });
    const err = await open(folder).catch((e) => e);
    expect(err).toBeInstanceOf(PlanVersionError);
    expect(err).toMatchObject({ fileVersion: 7, supportedVersion: 3 });
    expect(err.message).toBe("plan is schema version 7, but this Wirepath supports up to version 3");
  });

  it("refuses a newer Snapshot when listing", async () => {
    const future = { id: "snap-1", name: "future", parentId: null, createdAt: "2027-01-01T00:00:00.000Z" };
    const folder = await folderWith({
      "plan.json": sampleV1,
      "snapshots/snap-1-future.json": json({ ...future, plan: { ...v1(), schemaVersion: 9 } }),
    });
    const project = await open(folder);
    await expect(project.listSnapshots()).rejects.toBeInstanceOf(PlanVersionError);
  });

  it("does nothing for a plan already at the current version", async () => {
    const folder = createMemoryFolder();
    await createProject(folder, { name: "House" });
    const project = await openProject(folder);
    await project.save();
    expect(await folder.list("snapshots/")).toEqual([]);
  });
});

/** Open a v1 plan (the sample, changed by `edit`) and return the migrated v2 plan. */
const migrated = async (edit: (plan: any) => void = () => {}) => {
  const plan = v1();
  edit(plan);
  return (await open(await folderWith({ "plan.json": json(plan) }))).plan;
};

describe("schema v1 to v2", () => {
  it("splits a polyline Wall face into one face per segment; its Openings move to their segment", async () => {
    const plan = await migrated((p) => {
      p.counters["wall-face"] = 14;
      p.wallFaces.push({
        id: "wall-face-14",
        levelId: "level-1",
        polyline: [
          { x: 0, y: -3000 },
          { x: 4000, y: -3000 },
          { x: 4000, y: -1000 },
          { x: 6000, y: -1000 },
        ],
      });
      p.openings.push({ ...p.openings[0], id: "opening-10", wallFaceId: "wall-face-14", offsetMm: 4500 });
    });
    const face = (id: string) => plan.wallFaces.find((f) => f.id === id);
    expect(face("wall-face-14")).toEqual({
      id: "wall-face-14",
      levelId: "level-1",
      a: { x: 0, y: -3000 },
      b: { x: 4000, y: -3000 },
    });
    expect(face("wall-face-15")).toMatchObject({ a: { x: 4000, y: -3000 }, b: { x: 4000, y: -1000 } });
    expect(face("wall-face-16")).toMatchObject({ a: { x: 4000, y: -1000 }, b: { x: 6000, y: -1000 } });
    expect(plan.counters["wall-face"]).toBe(16);
    expect(plan.openings.find((o) => o.id === "opening-10")).toMatchObject({
      wallFaceId: "wall-face-15",
      offsetMm: 500,
    });
    expect(face("wall-face-1")).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 14700, y: 0 } });
  });

  it("collapses the sample's Terrace and Carport into the Level's one Outdoor Space", async () => {
    const plan = await migrated();
    expect(plan.spaces.filter((s) => s.kind === "outdoor")).toEqual([
      { id: "space-10", levelId: "level-1", kind: "outdoor", roomType: "outdoor", name: "Outdoor" },
    ]);
    expect(plan.spaces.map((s) => s.name)).not.toContain("Carport");
    expect(plan.counters.space).toBe(11);
    // The wall lights on the terrace and the carport.
    expect(plan.devices.filter((d) => d.spaceId === "space-10").map((d) => d.id)).toEqual([
      "device-12",
      "device-13",
    ]);
  });

  it("upgrades the Milestone 1 sample to a v2 plan that saves and reopens unchanged", async () => {
    // The frozen v1 file is the only Milestone 1 sample left: the shipped sample is a v2 house now.
    const folder = await folderWith({ "plan.json": sampleV1 });
    await (await open(folder)).save();
    const saved = await folder.read("plan.json");
    const { plan } = await open(folder);
    expect(plan.schemaVersion).toBe(SCHEMA_VERSION);
    expect([plan.lastSnapshotId, plan.counters.snap]).toEqual(["snap-1", 1]);
    // Milestone 1 never paired Walls; the first edit that touches faces pairs them.
    expect(plan.walls).toEqual([]);
    expect(plan.spaces.filter((s) => s.kind === "room")).toHaveLength(9);
    expect(plan.devices).toHaveLength(45);
    expect(plan.circuits).toHaveLength(13);
    await (await open(folder)).save();
    expect(await folder.read("plan.json")).toEqual(saved);
  });

  it("sets the length unit to millimetres", async () => {
    expect((await migrated()).preferences).toMatchObject({
      noMixingCrossSections: true,
      neutralAtSwitch: true,
      lengthUnit: "mm",
    });
  });

  it("gives a room its outline and no holes", async () => {
    const kitchen = (await migrated()).spaces[0]!;
    expect(kitchen).toMatchObject({ id: "space-1", kind: "room" });
    expect(kitchen.kind === "outdoor" ? undefined : kitchen.polygon).toEqual({
      outline: [
        { x: 0, y: 0 },
        { x: 3200, y: 0 },
        { x: 3200, y: 5600 },
        { x: 0, y: 5600 },
      ],
      holes: [],
    });
  });

  it("attaches wall devices to their nearest Wall face, at an offset and a height above the floor", async () => {
    const { devices } = await migrated((p) => {
      // On an upper Level, so the height counts from that Level's floor.
      p.counters.level = 2;
      p.counters["wall-face"] = 14;
      p.counters.space = 12;
      p.levels.push({ id: "level-2", name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 });
      p.spaces.push({ ...p.spaces[0], id: "space-12", levelId: "level-2" });
      p.wallFaces.push({
        id: "wall-face-14",
        levelId: "level-2",
        polyline: [
          { x: 3000, y: 0 },
          { x: 0, y: 0 },
        ],
      });
      p.devices.push({
        ...p.devices[13],
        id: "device-46",
        spaceId: "space-12",
        position: { x: 1000, y: 70, z: 3300 },
      });
    });
    const device = (id: string) => devices.find((d) => d.id === id);
    // The cooktop, 80 mm in front of the kitchen's west face (x 0, from y 0 to 5600).
    expect(device("device-41")).toEqual({
      id: "device-41",
      type: "cooktop",
      spaceId: "space-1",
      mount: "wall",
      wallFaceId: "wall-face-6",
      offsetMm: 2300,
      heightMm: 800,
    });
    // A terrace wall light on the north face, now in the Outdoor Space.
    expect(device("device-12")).toMatchObject({
      spaceId: "space-10",
      mount: "exterior-wall",
      wallFaceId: "wall-face-1",
      offsetMm: 6000,
      heightMm: 2200,
    });
    expect(device("device-46")).toMatchObject({ wallFaceId: "wall-face-14", offsetMm: 2000, heightMm: 300 });
  });

  it("keeps a ceiling device's plan position; its height is always the Level's ceiling", async () => {
    const { devices } = await migrated();
    expect(devices[0]).toEqual({
      id: "device-1",
      type: "light-ceiling",
      spaceId: "space-1",
      mount: "ceiling",
      position: { x: 1600, y: 1600 },
    });
  });

  it("gives device types their allowed mounts and default wall heights", async () => {
    const { catalog } = await migrated();
    const type = (id: string) => catalog.deviceTypes.find((t) => t.id === id);
    expect(type("socket")).toMatchObject({ mounts: ["wall", "exterior-wall"], wallHeightMm: 300 });
    expect(type("switch")).toMatchObject({ mounts: ["wall"], wallHeightMm: 1050 });
    expect(type("light-wall")).toMatchObject({ mounts: ["wall", "exterior-wall"], wallHeightMm: 2000 });
    expect(type("light-ceiling")!.mounts).toEqual(["ceiling"]);
    expect(type("light-ceiling")!.wallHeightMm).toBeUndefined();
  });

  it("gives each Opening the catalog Opening type of its kind and width, hinged left, swinging to its face", async () => {
    const { openings, catalog } = await migrated((p) => {
      p.counters.opening = 11;
      p.openings.push({ ...p.openings[0], id: "opening-10", widthMm: 800 });
      p.openings.push({ ...p.openings[0], id: "opening-11", kind: "window", widthMm: 1000, sillMm: 600 });
    });
    expect(openings[0]).toEqual({
      id: "opening-1",
      wallFaceId: "wall-face-2",
      type: "door-90",
      kind: "door",
      offsetMm: 1250,
      widthMm: 900,
      heightMm: 2100,
      sillMm: 0,
      hinge: "left",
      swing: "face",
    });
    expect(openings.find((o) => o.id === "opening-10")!.type).toBe("door-80");
    expect(openings.find((o) => o.id === "opening-11")).toMatchObject({
      type: "window-120",
      widthMm: 1000,
      sillMm: 600,
    });
    expect(catalog.openingTypes.map((t) => t.id)).toEqual([
      "door-90",
      "door-80",
      "passage",
      "window-120",
      "window-60",
      "patio-door",
      "fixed-glazing",
    ]);
  });

  it("turns the ridge axis into Eave faces: the outermost faces along the ridge", async () => {
    const [level] = (await migrated()).levels;
    expect(level!.roof).toEqual({
      kind: "gable",
      pitchDegrees: 25,
      kneeWallMm: 300,
      eaveWallFaceIds: ["wall-face-1", "wall-face-5"],
    });
    expect(level!.atticCablePlaneMm).toBe(2950);
  });

  it("puts a missing attic cable plane 250 mm above the ceiling", async () => {
    const { levels } = await migrated((p) => {
      p.counters.level = 2;
      p.levels.push({ id: "level-2", name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 });
    });
    expect(levels[1]!.atticCablePlaneMm).toBe(2750);
  });

  it("moves the Underlay onto the lowest Level, placed so calibration point A stays at the plan origin", async () => {
    const plan = await migrated((p) => {
      p.counters.level = 2;
      p.levels.unshift({ id: "level-2", name: "Basement", elevationMm: -2800, ceilingHeightMm: 2500 });
    });
    expect(plan).not.toHaveProperty("underlay");
    // 14,700 mm over 630 px: 23.33 mm per px, so pixel (148, 165) is at plan (-3453, -3850) from the origin.
    expect(plan.underlays).toEqual([
      {
        levelId: "level-2",
        file: "floorplan.jpg",
        calibration: { pointA: { x: 148, y: 165 }, pointB: { x: 778, y: 165 }, realLengthMm: 14700 },
        offset: { x: -3453, y: -3850 },
        opacity: 0.5,
      },
    ]);
  });

  it("gives each Wall its span along each face; a Wall on a split polyline face is dropped", async () => {
    const wall = (faceIds: string[]) => ({
      id: `wall:${faceIds.join(":")}`,
      faceIds,
      thicknessMm: 200,
      heightMm: 2700,
      material: "brick",
      locked: true,
    });
    const { walls } = await migrated((p) => {
      p.counters["wall-face"] = 14;
      p.wallFaces.push({
        id: "wall-face-14",
        levelId: "level-1",
        polyline: [
          { x: 0, y: -200 },
          { x: 4000, y: -200 },
          { x: 4000, y: 0 },
        ],
      });
      // The kitchen's south face (x 0 to 3200) pairs with the long face 200 mm south of it.
      p.walls.push(wall(["wall-face-3", "wall-face-4"]), wall(["wall-face-13"]), wall(["wall-face-14"]));
    });
    expect(walls).toEqual([
      {
        ...wall(["wall-face-3", "wall-face-4"]),
        spans: [
          { fromMm: 0, toMm: 3200 },
          { fromMm: 0, toMm: 3200 },
        ],
      },
      { ...wall(["wall-face-13"]), spans: [{ fromMm: 0, toMm: 9100 }] },
    ]);
  });

  it("creates an Outdoor Space on a Level that had no outdoor room", async () => {
    const plan = await migrated((p) => {
      p.counters.level = 2;
      p.levels.push({ id: "level-2", name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 });
    });
    expect(plan.spaces.filter((s) => s.kind === "outdoor").map((s) => [s.id, s.levelId, s.name])).toEqual([
      ["space-10", "level-1", "Outdoor"],
      ["space-12", "level-2", "Outdoor"],
    ]);
    expect(plan.counters.space).toBe(12);
  });
});

describe("schema v2 to v3", () => {
  const sampleV2 = fixture("sample-v2.json");

  it("opens the v2 sample as v3, converting nothing, with the original kept as a Snapshot", async () => {
    const folder = await folderWith({ "plan.json": sampleV2 });
    const project = await open(folder);
    expect(project.plan.schemaVersion).toBe(3);
    // Only the BOM settings (#261), the rule number overrides (#268), the RCD groups and the RCBO
    // choice (#271), the confirmed rules (#274), the attic area settings (#314) and the Device groups
    // (#316) are new: defaults fill them in.
    const { bomSettings, ruleSet, rcdGroups, deviceGroups, ...opened } = project.plan;
    const { outsideAreas, allowCrossings, ...attic } = opened.preferences.routingWeights.attic;
    expect([outsideAreas, allowCrossings]).toEqual(["neutral", true]);
    const rest = {
      ...opened,
      preferences: {
        ...opened.preferences,
        routingWeights: { ...opened.preferences.routingWeights, attic },
      },
    };
    expect(bomSettings).toEqual(DEFAULT_BOM_SETTINGS);
    expect(rcdGroups).toEqual([]);
    expect(deviceGroups).toEqual([]);
    const { overrides, rcboPerCircuit, confirmed, ...rules } = ruleSet;
    expect(overrides).toEqual({});
    expect(rcboPerCircuit).toBe(false);
    expect(confirmed).toEqual([]);
    // The rules the v2 copy predates come from the built-in set (see the next test); its own stay.
    const { ruleSet: oldRules, ...oldRest } = JSON.parse(sampleV2);
    expect({ ...rest, schemaVersion: 2 }).toEqual(oldRest);
    expect(rules).toMatchObject({ name: oldRules.name, parameters: oldRules.parameters });
    await project.save();
    const [snap] = await project.listSnapshots();
    expect(snap!.name).toBe("Before upgrade to schema v3");
    const [path] = (await folder.list("snapshots/")) as [string];
    expect(JSON.parse(await text(folder, path)).plan).toEqual(JSON.parse(sampleV2));
  });

  it("gives a rule set copied before a rule or number existed that rule's built-in values, once, on open", async () => {
    const old = JSON.parse(sampleV2);
    expect(old.ruleSet.parameters.rcdRatingA).toBeUndefined();
    expect(old.ruleSet.rules.some((r: { id: string }) => r.id === "main-fuse")).toBe(false);
    old.ruleSet.parameters.maxCircuitsPerRcd = 5; // the project's own number stays
    const folder = await folderWith({ "plan.json": json({ ...old, schemaVersion: 3 }) });
    const project = await open(folder);
    const { ruleSet } = project.plan;
    expect(ruleSet.parameters.rcdRatingA).toBe(40);
    expect(ruleSet.parameters.maxCircuitsPerRcd).toBe(5);
    expect(ruleSet.rules.map((r) => r.id)).toContain("main-fuse");
    const breaker = ruleSet.rules.find((r) => r.id === "breaker-vs-cross-section")!;
    expect(breaker.params).toMatchObject({ minCrossSectionMm2ForB10: 1.5, minCrossSectionMm2ForB25: 4 });
    expect(derive(project.plan).warnings).toBeDefined();
  });

  it("round-trips a v3 plan with an Alignment point byte-identically", async () => {
    const plan = JSON.parse(sampleV2);
    plan.schemaVersion = 3;
    plan.underlays[0].alignmentPoint = { x: 40, y: 50 };
    const folder = await folderWith({ "plan.json": json(plan) });
    await (await open(folder)).save();
    const first = await text(folder, "plan.json");
    expect(JSON.parse(first!).underlays[0].alignmentPoint).toEqual({ x: 40, y: 50 });
    await (await open(folder)).save();
    expect(await text(folder, "plan.json")).toBe(first);
    expect(await folder.list("snapshots/")).toEqual([]);
  });
});
