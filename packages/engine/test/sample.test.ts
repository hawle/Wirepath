import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  createMemoryFolder,
  createProjectFromSample,
  derive,
  openProject,
  sampleProjectFiles,
} from "../src/index.ts";
import { dec } from "./helpers.ts";

async function sampleFolder() {
  const folder = createMemoryFolder();
  for (const file of sampleProjectFiles()) await folder.write(file.path, file.content);
  return folder;
}

describe("sample project, input tier", () => {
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

  it("ships with its Walls paired: its faces are single room edges, so most stretches are unpaired", async () => {
    const { plan } = await openProject(await sampleFolder());
    // Only the Laundry's north face and the kitchen's south face are a Wall's two faces (200 mm).
    expect(plan.walls.filter((w) => w.faceIds.length === 2)).toEqual([
      expect.objectContaining({
        id: "wall:wall-face-3:wall-face-4",
        thicknessMm: 200,
        spans: [
          { fromMm: 0, toMm: 3200 },
          { fromMm: 0, toMm: 3200 },
        ],
      }),
    ]);
    const unpaired = derive(plan).warnings.filter((w) => w.ruleId === "unpaired-wall-face");
    expect(unpaired).toHaveLength(12);
    // wall-face-8 ends inside the band of that Wall: its last 200 mm are a T-junction, not unpaired.
    expect(plan.walls.find((w) => w.faceIds[0] === "wall-face-8")!.spans).toEqual([
      { fromMm: 0, toMm: 5600 },
    ]);
  });

  it("holds the prototype's house in millimetres", async () => {
    const { plan } = await openProject(await sampleFolder());
    const names = plan.spaces.map((s) => s.name);
    expect(names).toEqual([
      "Kitchen and dining",
      "Living",
      "Bedroom 3",
      "Bedroom 2",
      "Corridor",
      "Laundry",
      "Hallway",
      "Bathroom",
      "Bedroom 1",
      "Outdoor",
    ]);
    expect(plan.spaces.filter((s) => s.kind === "outdoor").map((s) => s.name)).toEqual(["Outdoor"]);
    const kitchen = plan.spaces[0]!;
    expect(kitchen.roomType).toBe("kitchen");
    expect(kitchen.kind === "room" && kitchen.polygon).toEqual({
      outline: [
        { x: 0, y: 0 },
        { x: 3200, y: 0 },
        { x: 3200, y: 5600 },
        { x: 0, y: 5600 },
      ],
      holes: [],
    });

    const level = plan.levels[0]!;
    expect(level.ceilingHeightMm).toBe(2700);
    expect(level.atticCablePlaneMm).toBe(2950);
    expect(level.roof).toEqual({
      kind: "gable",
      pitchDegrees: 25,
      kneeWallMm: 300,
      eaveWallFaceIds: ["wall-face-1", "wall-face-5"],
    });

    const avoid = plan.atticAreas.filter((a) => a.kind === "avoid");
    expect(avoid).toHaveLength(1);
    expect(avoid[0]!.polygon).toEqual([
      { x: 2000, y: 3700 },
      { x: 13000, y: 3700 },
      { x: 13000, y: 4400 },
      { x: 2000, y: 4400 },
    ]);
    expect(plan.atticAreas.filter((a) => a.kind === "trunk")).toHaveLength(2);
    expect(plan.atticAreas.filter((a) => a.kind === "keep-out")).toHaveLength(2);
  });

  it("holds the prototype's devices by type", async () => {
    const { plan } = await openProject(await sampleFolder());
    const count: Record<string, number> = {};
    for (const d of plan.devices) count[d.type] = (count[d.type] ?? 0) + 1;
    expect(count).toEqual({
      board: 1,
      "light-ceiling": 11,
      "light-wall": 2,
      socket: 19,
      switch: 8,
      cooktop: 1,
      oven: 1,
      dishwasher: 1,
      "washing-machine": 1,
    });
    const cooktop = plan.devices.find((d) => d.type === "cooktop")!;
    expect(cooktop).toMatchObject({
      mount: "wall",
      wallFaceId: "wall-face-6",
      offsetMm: 2300,
      heightMm: 800,
    });
  });

  it("calibrates the floor plan so the underlay lines up with the prototype's coordinates", async () => {
    const { plan } = await openProject(await sampleFolder());
    expect(plan.underlays[0]).toMatchObject({
      levelId: "level-1",
      calibration: { realLengthMm: 14700 },
      offset: { x: -3453, y: -3850 },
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

describe("sample project, accepted-result tier", () => {
  const sample = async () => (await openProject(await sampleFolder())).plan;

  it("holds the 13 Circuits L1 to D4 with the prototype's breakers", async () => {
    const { circuits } = await sample();
    expect(circuits.map((c) => [c.id, c.label])).toEqual(
      ["L1", "L2", "L3", "L4", "S1", "S2", "S3", "S4", "S5", "D1", "D2", "D3", "D4"].map((l, i) => [
        `circuit-${i + 1}`,
        l,
      ]),
    );
    expect(circuits.find((c) => c.label === "D1")!.breaker).toEqual({ curve: "B", ratingA: 16, poles: 3 });
    expect(circuits.find((c) => c.label === "L1")!.breaker).toEqual({ curve: "B", ratingA: 10, poles: 1 });
  });

  it("holds Cables of the right kinds: D1 to D4 direct, L2's Feeder 5x1.5, D1 5x2.5", async () => {
    const { circuits, cables } = await sample();
    const of = (label: string) =>
      cables.filter((c) => c.circuitId === circuits.find((x) => x.label === label)!.id);
    for (const d of ["D1", "D2", "D3", "D4"]) {
      expect(of(d).map((c) => c.kind)).toEqual(["direct"]);
    }
    expect(of("D1")[0]!.type).toBe("nym-j-5x2.5");
    expect(of("D2")[0]!.type).toBe("nym-j-3x2.5");
    expect(
      of("L2")
        .filter((c) => c.kind === "feeder")
        .map((c) => c.type),
    ).toEqual(["nym-j-5x1.5"]);
    for (const label of ["L1", "L3", "L4", "S1", "S2", "S3", "S4", "S5"]) {
      expect(of(label).filter((c) => c.kind === "feeder")).toHaveLength(1);
    }
    expect(of("S3").filter((c) => c.kind === "hub-link")).toHaveLength(2);
    expect(of("L1").filter((c) => c.kind === "switch-cable")).toHaveLength(2);
  });

  it("starts every Feeder and Direct connection at the Board, a Device of type board on the hallway wall", async () => {
    const { devices, cables } = await sample();
    const board = devices.find((d) => d.type === "board")!;
    expect(board).toMatchObject({ mount: "wall", wallFaceId: "wall-face-9", offsetMm: 800, heightMm: 1500 });
    for (const c of cables.filter((c) => c.kind === "feeder" || c.kind === "direct"))
      expect(c.from).toBe(board.id);
  });

  it("holds one Pinned 1.5 and one Pinned 2.5 mm2 Room junction box at 2,400 mm per room", async () => {
    const { boxes, spaces } = await sample();
    expect(boxes).toHaveLength(16);
    expect(boxes.every((b) => b.type === "room-junction" && b.pinned && b.position.z === 2400)).toBe(true);
    const kitchen = spaces.find((s) => s.name === "Kitchen and dining")!;
    expect(
      boxes
        .filter((b) => b.spaceId === kitchen.id)
        .map((b) => b.crossSectionMm2)
        .sort(),
    ).toEqual([1.5, 2.5]);
  });

  it("holds a Route with Segments for every Cable, exactly one run Pinned", async () => {
    const { cables, routes, segments } = await sample();
    expect(routes.map((r) => r.cableId).sort()).toEqual(cables.map((c) => c.id).sort());
    for (const r of routes) expect(r.segmentIds.length).toBeGreaterThan(0);
    const pinnedCables = cables.filter((c) => c.pinned);
    expect(pinnedCables).toHaveLength(1);
    expect(pinnedCables[0]!.kind).toBe("feeder");
    const pinnedRoutes = routes.filter((r) => r.pinned);
    expect(pinnedRoutes.map((r) => r.cableId)).toEqual([pinnedCables[0]!.id]);
    expect(
      segments
        .filter((s) => s.pinned)
        .map((s) => s.id)
        .sort(),
    ).toEqual([...pinnedRoutes[0]!.segmentIds].sort());
  });

  it("keeps the prototype's geometry: the pinned L2 Feeder rises at the Board, runs in the attic, drops to the hallway box", async () => {
    const { cables, routes, segments } = await sample();
    const feeder = cables.find((c) => c.pinned)!;
    const route = routes.find((r) => r.cableId === feeder.id)!;
    const segs = route.segmentIds.map((id) => segments.find((s) => s.id === id)!);
    expect(segs[0]!.kind).toBe("drop");
    expect(segs[0]!.path[0]).toEqual({ x: 3350, y: 6600, z: 1900 });
    expect(segs[0]!.path[1]!.z).toBe(2950);
    expect(segs.at(-1)!.path.at(-1)).toEqual({ x: 3380, y: 7400, z: 2400 });
  });

  it("holds the walkway Crossing as a crossing Segment and names Trunk areas on trunk Segments", async () => {
    const { segments, atticAreas } = await sample();
    expect(segments.some((s) => s.kind === "crossing")).toBe(true);
    const trunkAreaIds = atticAreas.filter((a) => a.kind === "trunk").map((a) => a.id);
    for (const s of segments.filter((s) => s.trunkId !== undefined))
      expect(trunkAreaIds).toContain(s.trunkId);
  });

  it("holds a Switched output per switch", async () => {
    const { switchedOutputs, devices } = await sample();
    expect(switchedOutputs).toHaveLength(8);
    const types = new Set(
      switchedOutputs.flatMap((o) => o.switchIds).map((id) => devices.find((d) => d.id === id)!.type),
    );
    expect([...types]).toEqual(["switch"]);
  });
});
