import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createMemoryFolder, createProject, openProject, Plan, type Folder } from "../src/index.ts";
import { editJson, enc, planErrors, region, square, text } from "./helpers.ts";

/**
 * A plan.json holding one of every input-tier object, and every schema v2 field, arrays
 * deliberately out of ID order.
 */
async function folderWithEveryInputObject(): Promise<Folder> {
  const folder = createMemoryFolder();
  await createProject(folder, { name: "Fixture house" });
  const plan = JSON.parse(await text(folder, "plan.json"));
  Object.assign(plan, {
    preferences: { ...plan.preferences, lengthUnit: "cm" },
    counters: {
      level: 2,
      space: 4,
      "wall-face": 2,
      "room-divider": 1,
      opening: 2,
      "attic-area": 3,
      device: 3,
      "circuit-group": 1,
      waypoint: 1,
    },
    underlays: [
      {
        levelId: "level-1",
        file: "floorplan.png",
        calibration: { pointA: { x: 100, y: 200 }, pointB: { x: 900, y: 200 }, realLengthMm: 8000 },
        checkMeasurement: { pointA: { x: 900, y: 200 }, pointB: { x: 900, y: 700 }, realLengthMm: 5100 },
        offset: { x: -1000, y: -2000 },
        opacity: 0.5,
      },
    ],
    levels: [
      {
        id: "level-2",
        name: "Attic",
        elevationMm: 2700,
        ceilingHeightMm: 2200,
        atticCablePlaneMm: 2400,
        roof: { kind: "gable", pitchDegrees: 30, kneeWallMm: 400, eaveWallFaceIds: ["wall-face-1"] },
      },
      { id: "level-1", name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700, atticCablePlaneMm: 2950 },
    ],
    spaces: [
      {
        id: "space-2",
        levelId: "level-1",
        kind: "room",
        roomType: "living",
        name: "Living",
        polygon: { outline: square(5000, 0, 4000), holes: [square(6000, 1000, 1000)] },
        wallZoneMode: "vertical+upper",
      },
      {
        id: "space-1",
        levelId: "level-1",
        kind: "room",
        roomType: "kitchen",
        name: "Kitchen",
        polygon: region(0, 0, 4000),
      },
      { id: "space-4", levelId: "level-2", kind: "outdoor", roomType: "outdoor", name: "Attic outdoor" },
      { id: "space-3", levelId: "level-1", kind: "outdoor", roomType: "outdoor", name: "Garden" },
    ],
    wallFaces: [
      {
        id: "wall-face-2",
        levelId: "level-1",
        a: { x: 120, y: 0 },
        b: { x: 120, y: 4000 },
      },
      {
        id: "wall-face-1",
        levelId: "level-1",
        a: { x: 0, y: 0 },
        b: { x: 0, y: 4000 },
      },
    ],
    roomDividers: [
      {
        id: "room-divider-1",
        levelId: "level-1",
        polyline: [
          { x: 4000, y: 0 },
          { x: 4000, y: 4000 },
        ],
      },
    ],
    openings: [
      {
        id: "opening-1",
        wallFaceId: "wall-face-1",
        type: "door-90",
        kind: "door",
        offsetMm: 600,
        widthMm: 900,
        heightMm: 2100,
        sillMm: 0,
        hinge: "right",
        swing: "partner",
      },
      {
        id: "opening-2",
        wallFaceId: "wall-face-2",
        type: "passage",
        kind: "door",
        offsetMm: 2000,
        widthMm: 800,
        heightMm: 2000,
        sillMm: 0,
        hinge: "none",
      },
    ],
    atticAreas: [
      { id: "attic-area-3", levelId: "level-2", kind: "keep-out", polygon: square(8000, 3000, 800) },
      { id: "attic-area-1", levelId: "level-2", kind: "trunk", polygon: square(0, 0, 1200) },
      { id: "attic-area-2", levelId: "level-2", kind: "avoid", polygon: square(2000, 3700, 700) },
    ],
    devices: [
      {
        id: "device-3",
        type: "light-wall",
        spaceId: "space-3",
        mount: "exterior-wall",
        wallFaceId: "wall-face-1",
        offsetMm: 2000,
        heightMm: 2000,
      },
      {
        id: "device-2",
        type: "socket",
        spaceId: "space-1",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 900,
        heightMm: 300,
        gangs: 2,
        designLoadW: 400,
        ipRating: 20,
      },
      {
        id: "device-1",
        type: "light-ceiling",
        spaceId: "space-1",
        mount: "ceiling",
        position: { x: 2000, y: 2000 },
      },
    ],
    circuitGroups: [
      {
        id: "circuit-group-1",
        name: "Lighting - Kitchen/Dining",
        kind: "lights",
        roomTypes: ["kitchen", "dining"],
        breaker: { curve: "B", ratingA: 10, poles: 1 },
        crossSectionMm2: 1.5,
      },
    ],
    circuits: [
      {
        id: "circuit-1",
        label: "D1",
        breaker: { curve: "B", ratingA: 16, poles: 1 },
        deviceIds: [],
        pinnedDeviceIds: [],
        starWiring: false,
      },
    ],
    cables: [
      {
        id: "cable:circuit-1:direct:device-1:device-2:1",
        type: "nym-j-3x1.5",
        circuitId: "circuit-1",
        kind: "direct",
        from: "device-1",
        to: "device-2",
      },
    ],
    waypoints: [
      {
        id: "waypoint-1",
        cableId: "cable:circuit-1:direct:device-1:device-2:1",
        position: { x: 3000, y: 3000, z: 2950 },
      },
    ],
    dismissedCrossings: [{ id: "crossing-attic-area-2-1", atticAreaId: "attic-area-2" }],
  });
  await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
  return folder;
}

describe("input tier", () => {
  it("round-trips a project holding every input-tier object byte-identically, sorted by ID", async () => {
    const folder = await folderWithEveryInputObject();
    const first = await openProject(folder);
    await first.save();
    const saved = await text(folder, "plan.json");

    const second = await openProject(folder);
    await second.save();
    expect(await text(folder, "plan.json")).toBe(saved);

    const json = JSON.parse(saved);
    for (const key of [
      "levels",
      "spaces",
      "wallFaces",
      "roomDividers",
      "openings",
      "atticAreas",
      "devices",
      "circuitGroups",
      "waypoints",
      "dismissedCrossings",
    ]) {
      expect(json[key].length, key).toBeGreaterThan(0);
    }
    expect(json.underlays[0].checkMeasurement.realLengthMm).toBe(5100);
    expect(json.atticAreas.map((a: { id: string }) => a.id)).toEqual([
      "attic-area-1",
      "attic-area-2",
      "attic-area-3",
    ]);
    expect(json.devices.map((d: { id: string }) => d.id)).toEqual(["device-1", "device-2", "device-3"]);
    expect(json.preferences.lengthUnit).toBe("cm");
    expect(json.openings[1]).not.toHaveProperty("swing");
    expect(json.spaces[1].polygon.holes).toHaveLength(1);
    expect(json.spaces[0].polygon.outline[1]).toEqual({ x: 4000, y: 0 });
  });

  it("refuses an input object with an invalid value, naming its JSON path", async () => {
    const folder = await folderWithEveryInputObject();
    await editJson(folder, "plan.json", (plan) => {
      plan.spaces[0].roomType = "dungeon";
      plan.devices[2].position.x = 1.5;
    });

    const errors = await planErrors(openProject(folder));
    expect(errors.some((e) => e.startsWith("spaces[0].roomType:"))).toBe(true);
    expect(errors.some((e) => e.startsWith("devices[2].position.x:"))).toBe(true);
  });
});

describe("Underlay", () => {
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);
  const calibration = { pointA: { x: 100, y: 200 }, pointB: { x: 1100, y: 200 }, realLengthMm: 10000 };
  const level = { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 };

  it("stores the floor plan image as its own file and only its name in plan.json, one per Level", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "House" });
    const ground = project.addLevel(level);
    const upper = project.addLevel({ ...level, elevationMm: 3000 });
    await project.setUnderlay(ground, { name: "floorplan.png", bytes: png }, calibration);
    await project.setUnderlay(upper, { name: "upper.png", bytes: png }, calibration, 0.4);
    await project.setUnderlay(ground, { name: "ground.png", bytes: png }, calibration);
    await project.save();

    expect(await folder.read("floorplan.png")).toEqual(png);
    const reopened = await openProject(folder);
    // 10 mm per px: calibration point A (100, 200) lands on the plan origin.
    expect(reopened.plan.underlays).toEqual([
      { levelId: ground, file: "ground.png", calibration, offset: { x: -1000, y: -2000 }, opacity: 1 },
      { levelId: upper, file: "upper.png", calibration, offset: { x: -1000, y: -2000 }, opacity: 0.4 },
    ]);
    expect(await text(folder, "plan.json")).not.toContain("137");
  });

  it("rejects an image name that points outside the project folder root", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    const ground = project.addLevel(level);
    await expect(
      project.setUnderlay(ground, { name: "../x.png", bytes: png }, calibration),
    ).rejects.toThrow();
  });

  it("refuses an Underlay for a Level that does not exist", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    await expect(project.setUnderlay("level-7", { name: "x.png", bytes: png }, calibration)).rejects.toThrow(
      /level-7/,
    );
  });

  it("refuses two Underlays on one Level, and one on a Level that does not exist", async () => {
    const folder = await folderWithEveryInputObject();
    await editJson(folder, "plan.json", (plan) => {
      plan.underlays.push(
        { ...plan.underlays[0], file: "other.png" },
        { ...plan.underlays[0], levelId: "level-9" },
      );
    });
    expect(await planErrors(openProject(folder))).toEqual([
      "underlays[2].levelId: level-9 does not exist",
      "levels[1]: level-1 has 2 Underlays",
    ]);
  });
});

describe("catalog and rule set", () => {
  it("copies a real default catalog and rule set into each new project", async () => {
    const { plan } = await createProject(createMemoryFolder(), { name: "House" });
    const cables = plan.catalog.cableTypes.map((c) => `${c.cores}x${c.crossSectionMm2}`);
    for (const wanted of ["3x1.5", "5x1.5", "7x1.5", "3x2.5", "5x2.5"]) expect(cables).toContain(wanted);
    expect(plan.catalog.conduitTypes.some((c) => c.kind === "rigid")).toBe(true);
    expect(plan.catalog.conduitTypes.some((c) => c.kind === "corrugated")).toBe(true);
    const oven = plan.catalog.deviceTypes.find((d) => d.id === "oven")!;
    expect(oven).toMatchObject({ designLoadW: 3500, dedicated: true, direct: true });
    expect(plan.catalog.deviceTypes.find((d) => d.id === "light-ceiling")!.designLoadW).toBe(60);
    expect(plan.ruleSet.rules.length).toBeGreaterThanOrEqual(8);
    expect(plan.ruleSet.rules.every((r) => r.source.length > 0)).toBe(true);
    expect(plan.ruleSet.parameters.diversitySockets).toBe(0.5);
  });

  it("holds Opening types with their default sizes, hinge and swing, and device mounts and wall heights", async () => {
    const { plan } = await createProject(createMemoryFolder(), { name: "House" });
    const opening = (id: string) => plan.catalog.openingTypes.find((t) => t.id === id);
    expect(opening("door-90")).toEqual({
      id: "door-90",
      name: "Door 90",
      kind: "door",
      widthMm: 900,
      heightMm: 2100,
      sillMm: 0,
      hinge: "left",
      swing: "face",
    });
    expect(opening("window-120")).toMatchObject({
      kind: "window",
      widthMm: 1200,
      heightMm: 1200,
      sillMm: 900,
    });
    expect(opening("patio-door")).toMatchObject({ kind: "window", widthMm: 900, heightMm: 2100, sillMm: 0 });
    expect(opening("passage")).toEqual({
      id: "passage",
      name: "Passage",
      kind: "door",
      widthMm: 900,
      heightMm: 2100,
      sillMm: 0,
      hinge: "none",
    });
    const device = (id: string) => plan.catalog.deviceTypes.find((t) => t.id === id)!;
    expect([
      device("socket").wallHeightMm,
      device("switch").wallHeightMm,
      device("light-wall").wallHeightMm,
    ]).toEqual([300, 1050, 2000]);
    expect(device("light-ceiling").mounts).toEqual(["ceiling"]);
  });

  it("keeps edited catalog values through save and open, without touching other projects", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "House" });
    project.updateCatalog((catalog) => ({
      ...catalog,
      cableTypes: catalog.cableTypes.map((c) =>
        c.cores === 3 && c.crossSectionMm2 === 2.5 ? { ...c, outerDiameterMm: 11.2 } : c,
      ),
    }));
    await project.save();

    const reopened = await openProject(folder);
    expect(
      reopened.plan.catalog.cableTypes.find((c) => c.cores === 3 && c.crossSectionMm2 === 2.5)!
        .outerDiameterMm,
    ).toBe(11.2);

    const other = await createProject(createMemoryFolder(), { name: "Other" });
    expect(
      other.plan.catalog.cableTypes.find((c) => c.cores === 3 && c.crossSectionMm2 === 2.5)!.outerDiameterMm,
    ).not.toBe(11.2);
  });

  it("rejects a catalog edit that breaks the schema", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    expect(() =>
      project.updateCatalog((c) => ({
        ...c,
        conduitTypes: [{ ...c.conduitTypes[0]!, innerDiameterMm: -1 }],
      })),
    ).toThrow();
  });
});

describe("generated JSON Schema", () => {
  it("covers every input-tier type, and is up to date", () => {
    const schema = JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8"));
    const required: string[] = schema.required;
    for (const key of [
      "underlays",
      "spaces",
      "wallFaces",
      "roomDividers",
      "openings",
      "atticAreas",
      "devices",
      "circuitGroups",
      "waypoints",
      "dismissedCrossings",
      "catalog",
      "ruleSet",
    ]) {
      expect(required, key).toContain(key);
    }
    expect(schema).toEqual({
      title: "Wirepath plan.json",
      ...JSON.parse(JSON.stringify(z.toJSONSchema(Plan))),
    });
  });
});
