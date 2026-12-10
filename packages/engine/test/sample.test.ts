import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { buildSampleHouse } from "../scripts/sample-build.ts";
import {
  ATTIC_AREAS,
  CALIBRATION,
  CHECK_MEASUREMENT,
  DEVICES,
  EAVES,
  GARAGE,
  KITCHEN_DIVIDER,
  OPENINGS,
  ROOF,
  ROOMS,
  WALLS,
} from "../src/example-house.ts";
import {
  boardOrder,
  circuitSummary,
  circuitWiring,
  createMemoryFolder,
  createProjectFromSample,
  derive,
  openProject,
  sampleProjectFiles,
  serializePlan,
} from "../src/index.ts";
import { dec } from "./helpers.ts";

async function sampleFolder() {
  const folder = createMemoryFolder();
  for (const file of sampleProjectFiles()) await folder.write(file.path, file.content);
  return folder;
}

const counts = (values: readonly string[]) =>
  Object.fromEntries([...new Set(values)].sort().map((v) => [v, values.filter((x) => x === v).length]));

describe("sample project", () => {
  it("opens through the public API, so it is shape- and reference-valid", async () => {
    const project = await openProject(await sampleFolder());
    expect(project.plan.name).toBe("Sample house");
  });

  it("is accepted by the committed JSON Schema", async () => {
    const schema = JSON.parse(readFileSync(new URL("../schema/plan.schema.json", import.meta.url), "utf8"));
    const folder = await sampleFolder();
    const plan = JSON.parse(dec.decode((await folder.read("plan.json"))!));
    const validate = new Ajv2020({ strict: false }).compile(schema);
    expect(validate(plan), JSON.stringify(validate.errors)).toBe(true);
  });

  it("saves unchanged to identical bytes, and ships the floor plan image next to plan.json", async () => {
    const folder = await sampleFolder();
    const before = await folder.read("plan.json");
    const project = await openProject(folder);
    await project.save();
    expect(await folder.read("plan.json")).toEqual(before);
    const image = await folder.read(project.plan.underlays[0]!.file);
    expect(image!.length).toBeGreaterThan(30_000);
  });

  it("is what the engine edits build: regenerate it with `pnpm generate:sample` after changing the house or an edit", async () => {
    const { plan } = await openProject(await sampleFolder());
    expect(serializePlan(plan)).toBe(serializePlan(buildSampleHouse()));
  });

  it("has no Warnings but its unswitched lights, the main fuse and IP ratings, and every Wall made of two faces", async () => {
    const { plan } = await openProject(await sampleFolder());
    // The Kitchen, Laundry, Bedroom 2, Garage and outdoor lights have no switch: they show Add switch.
    const room = (id: string) => {
      const device = plan.devices.find((d) => d.id === id);
      return device === undefined ? id : plan.spaces.find((s) => s.id === device.spaceId)!.name;
    };
    expect(derive(plan).warnings.map((w) => `${w.ruleId} ${room(w.objectIds[0]!)}`)).toEqual([
      "light-not-switched Kitchen",
      "light-not-switched Laundry",
      "light-not-switched Bedroom 2",
      "light-not-switched Garage",
      "light-not-switched Outdoor",
      // The oven's phase carries 3.5 kW + a third of the cooktop's 7.2 kW: 25.7 A on 25 A, and no
      // other placement of the phases fits (#274).
      "main-fuse-exceeded main",
      // The rule checks (#274) on the house as drawn: IP20 devices in wet and outdoor rooms.
      "ip-rating-by-room-type Laundry",
      "ip-rating-by-room-type Laundry",
      "ip-rating-by-room-type Laundry",
      "ip-rating-by-room-type Bathroom",
      "ip-rating-by-room-type Garage",
      "ip-rating-by-room-type Bathroom",
      "ip-rating-by-room-type Outdoor",
      "ip-rating-by-room-type Bathroom",
    ]);
    // A Wall per face of the chains, and four for the Garage.
    const chainFaces = WALLS.reduce((n, chain) => n + chain.points.length - 1, 0);
    expect(plan.walls).toHaveLength(chainFaces + 4);
    expect(plan.walls.every((w) => w.faceIds.length === 2)).toBe(true);
  });

  it("holds its proposed Circuits, boxes and Cables, its switch links, and no Routes or Route legs yet", async () => {
    const { plan } = await openProject(await sampleFolder());
    expect(boardOrder(plan).map((c) => `${c.label} ${circuitSummary(plan, c.id)!.name}`)).toEqual([
      "L1 Lighting – Kitchen/Dining",
      "L2 Lighting – Living/Bath",
      "L3 Lighting – Bedrooms",
      "L4 Lighting – Outdoor",
      "L5 Lighting – Other",
      "S1 Sockets – Kitchen",
      "S2 Sockets – Living/Dining",
      "S3 Sockets – Bedrooms",
      "S4 Sockets – Bathroom",
      "S5 Sockets – Other",
      "D1 Washing machine",
      "D2 Cooktop (3-phase)",
      "D3 Oven",
      "D4 Dishwasher",
    ]);
    // A Room junction box per room and cross-section (the Garage has only a light).
    const room = (id: string) => plan.spaces.find((s) => s.id === id)!.name;
    expect(plan.boxes.map((b) => `${room(b.spaceId)} ${b.crossSectionMm2}`).sort()).toEqual([
      "Bathroom 1.5",
      "Bathroom 2.5",
      "Bedroom 1 1.5",
      "Bedroom 1 2.5",
      "Bedroom 2 1.5",
      "Bedroom 2 2.5",
      "Bedroom 3 1.5",
      "Bedroom 3 2.5",
      "Garage 1.5",
      "Kitchen 1.5",
      "Kitchen 2.5",
      "Laundry 1.5",
      "Laundry 2.5",
      "Living 1.5",
      "Living 2.5",
    ]);
    // Bedrooms: Feeder to Bedroom 1, nearest the board, then on to Bedroom 3 and Bedroom 2.
    const bedrooms = boardOrder(plan).find((c) => c.label === "L3")!;
    expect(
      circuitWiring(plan, bedrooms.id)!.boxIds.map((id) =>
        room(plan.boxes.find((b) => b.id === id)!.spaceId),
      ),
    ).toEqual(["Bedroom 1", "Bedroom 3", "Bedroom 2"]);
    const kinds = plan.cables.map((c) => c.kind);
    expect(
      Object.fromEntries(
        ["feeder", "hub-link", "chain-hop", "switch-cable", "direct"].map((k) => [
          k,
          kinds.filter((x) => x === k).length,
        ]),
      ),
    ).toEqual({ feeder: 11, "hub-link": 6, "chain-hop": 18, "switch-cable": 4, direct: 3 });
    // Gang 1 of each switch turns on its room's lights.
    const deviceRoom = (id: string) => room(plan.devices.find((d) => d.id === id)!.spaceId);
    expect(
      plan.switchedOutputs.map(
        (o) => `${o.switches.map((s) => deviceRoom(s.deviceId)).join("+")}: ${o.lightIds.length}`,
      ),
    ).toEqual(["Living: 2", "Bedroom 1: 1", "Bedroom 3: 1", "Bathroom: 1"]);
    expect(plan.routes).toEqual([]);
    expect(plan.routeLegs).toEqual([]);
  });

  it("holds the example house's rooms: one Level, the Outdoor area and a room of each type in the table", async () => {
    const { plan } = await openProject(await sampleFolder());
    expect(plan.levels.map((l) => [l.id, l.name, l.ceilingHeightMm])).toEqual([
      ["level-1", "Ground floor", 2700],
    ]);
    const rooms = plan.spaces.filter((s) => s.kind === "room");
    const expected = [...ROOMS, KITCHEN_DIVIDER.room, GARAGE.room];
    expect(rooms.map((r) => [r.name, r.roomType]).sort()).toEqual(
      expected.map((r) => [r.name, r.roomType]).sort(),
    );
    expect(plan.spaces.filter((s) => s.kind === "outdoor").map((s) => s.name)).toEqual(["Outdoor"]);
  });

  it("holds the table's Openings and devices, each device in its room", async () => {
    const { plan } = await openProject(await sampleFolder());
    expect(counts(plan.openings.map((o) => o.type))).toEqual(counts(OPENINGS.map((o) => o.type)));
    for (const opening of OPENINGS.filter((o) => o.widthMm !== undefined)) {
      expect(
        plan.openings.find((o) => o.type === opening.type && o.widthMm === opening.widthMm),
      ).toBeDefined();
    }
    // Every catalog device type but Milestone 5's AC unit and Boiler (they go on extra Meters, which
    // the sample has none of), one main board, each device in its room (exterior ones Outdoor).
    const extraMeterTypes = new Set(["ac-unit", "boiler"]);
    expect(new Set(plan.devices.map((d) => d.type))).toEqual(
      new Set(plan.catalog.deviceTypes.map((t) => t.id).filter((id) => !extraMeterTypes.has(id))),
    );
    expect(plan.devices.filter((d) => d.type === "board")).toHaveLength(1);
    expect(
      plan.devices.map((d) => [d.type, d.mount, plan.spaces.find((s) => s.id === d.spaceId)!.name]),
    ).toEqual(DEVICES.map((d) => [d.type, d.mount, d.room]));
    for (const [i, d] of DEVICES.entries()) {
      if (d.mount !== "ceiling" && d.heightMm !== undefined)
        expect(plan.devices[i]).toMatchObject({ heightMm: d.heightMm });
    }
  });

  it("holds the roof, its Eave faces and the Attic areas", async () => {
    const { plan } = await openProject(await sampleFolder());
    const level = plan.levels[0]!;
    expect(level.roof).toMatchObject(ROOF);
    expect(level.roof!.eaveWallFaceIds).toHaveLength(EAVES.length);
    expect(plan.atticAreas.map((a) => a.kind)).toEqual(ATTIC_AREAS.map((a) => a.kind));
  });

  it("calibrates the floor plan image on Bedroom 1's inner width, with its check measurement", async () => {
    const { plan } = await openProject(await sampleFolder());
    expect(plan.underlays).toHaveLength(1);
    expect(plan.underlays[0]).toMatchObject({
      levelId: "level-1",
      file: "floorplan.jpg",
      calibration: CALIBRATION,
      checkMeasurement: CHECK_MEASUREMENT,
    });
  });
});

describe("new project from the sample", () => {
  it("writes plan.json and the image, and opens without validation errors", async () => {
    const folder = createMemoryFolder();
    const project = await createProjectFromSample(folder);
    expect(project.plan.name).toBe("Sample house");
    expect(await folder.read("plan.json")).toBeDefined();
    expect((await folder.read(project.plan.underlays[0]!.file))!.length).toBeGreaterThan(30_000);
    expect((await openProject(folder)).plan).toEqual(project.plan);
    // The folder interface holds files only, so the (empty) snapshots/ folder is not written.
    expect(await folder.list("snapshots/")).toEqual([]);
    expect(await project.listSnapshots()).toEqual([]);
  });

  it("is a working project: it snapshots", async () => {
    const project = await createProjectFromSample(createMemoryFolder(), {
      now: () => new Date("2026-11-29T10:00:00Z"),
    });
    const id = await project.createSnapshot("As drawn");
    expect((await project.listSnapshots()).map((s) => [s.id, s.name, s.parentId])).toEqual([
      [id, "As drawn", null],
    ]);
  });
});
