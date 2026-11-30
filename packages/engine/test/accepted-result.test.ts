import { describe, expect, it } from "vitest";
import {
  Plan,
  Warning,
  cableId,
  compareIds,
  conductorId,
  createMemoryFolder,
  createProject,
  deriveId,
  jointId,
  openProject,
  roomJunctionBoxId,
  routeId,
  segmentId,
  wallId,
  type Folder,
} from "../src/index.ts";
import { editJson, enc, planErrors, text } from "./helpers.ts";

const box1 = roomJunctionBoxId("space-1", 1.5);
const box2 = roomJunctionBoxId("space-2", 1.5);
const ends = { circuitId: "circuit-3", kind: "hub-link", from: box1, to: box2 } as const;
const p = (x: number, y: number, z: number) => ({ x, y, z });

/** A plan.json holding every accepted-result object, arrays deliberately out of ID order. */
async function folderWithResults(): Promise<Folder> {
  const folder = createMemoryFolder();
  await createProject(folder, { name: "Results" });
  const plan = JSON.parse(await text(folder, "plan.json"));
  const cable = cableId(ends);
  const route = routeId(cable);
  Object.assign(plan, {
    counters: { circuit: 3, "switched-output": 1 },
    levels: [
      { id: "level-1", name: "Ground", elevationMm: 0, ceilingHeightMm: 2700, atticCablePlaneMm: 2950 },
    ],
    spaces: [
      ...[1, 2].map((n) => ({
        id: `space-${n}`,
        levelId: "level-1",
        kind: "room",
        roomType: "living",
        name: `Room ${n}`,
        polygon: {
          outline: [p(0, 0, 0), p(1000, 0, 0), p(1000, 1000, 0)].map(({ x, y }) => ({ x, y })),
          holes: [],
        },
      })),
      { id: "space-3", levelId: "level-1", kind: "outdoor", roomType: "outdoor", name: "Outdoor" },
    ],
    wallFaces: [1, 2, 3].map((n) => ({
      id: `wall-face-${n}`,
      levelId: "level-1",
      a: { x: 0, y: n },
      b: { x: 1000, y: n },
    })),
    atticAreas: [
      {
        id: "attic-area-1",
        levelId: "level-1",
        kind: "trunk",
        polygon: [
          { x: 0, y: 0 },
          { x: 1000, y: 0 },
          { x: 1000, y: 1000 },
        ],
      },
    ],
    devices: [
      {
        id: "device-1",
        type: "light-ceiling",
        spaceId: "space-1",
        mount: "ceiling",
        position: { x: 500, y: 500 },
      },
      {
        id: "device-2",
        type: "switch",
        spaceId: "space-1",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 500,
        heightMm: 1100,
      },
    ],
    walls: [
      {
        id: wallId(["wall-face-3"]),
        faceIds: ["wall-face-3"],
        spans: [{ fromMm: 0, toMm: 1000 }],
        thicknessMm: 100,
        heightMm: 2700,
        material: "drywall",
        pinned: false,
      },
      {
        id: wallId(["wall-face-2", "wall-face-1"]),
        faceIds: ["wall-face-1", "wall-face-2"],
        spans: [
          { fromMm: 0, toMm: 1000 },
          { fromMm: 0, toMm: 1000 },
        ],
        thicknessMm: 120,
        heightMm: 2700,
        material: "brick",
      },
    ],
    boxes: [
      {
        id: box2,
        type: "room-junction",
        position: p(5000, 100, 2400),
        spaceId: "space-2",
        crossSectionMm2: 1.5,
      },
      {
        id: box1,
        type: "room-junction",
        position: p(100, 100, 2400),
        spaceId: "space-1",
        crossSectionMm2: 1.5,
        pinned: false,
      },
    ],
    circuits: [
      {
        id: "circuit-3",
        label: "L3",
        breaker: { curve: "B", ratingA: 10, poles: 1 },
        deviceIds: ["device-1"],
        pinnedDeviceIds: [],
        starWiring: false,
      },
    ],
    switchedOutputs: [
      {
        id: "switched-output-1",
        circuitId: "circuit-3",
        lightIds: ["device-1"],
        switchIds: ["device-2"],
        mode: "travelers",
      },
    ],
    cables: [
      { id: cable, type: "nym-j-3x1.5", circuitId: "circuit-3", kind: "hub-link", from: box1, to: box2 },
    ],
    routes: [
      {
        id: route,
        cableId: cable,
        segmentIds: [segmentId(route, "trunk", 1), segmentId(route, "trunk", 2)],
        waypointIds: [],
        pinnedTrunkIds: [],
      },
    ],
    segments: [
      {
        id: segmentId(route, "trunk", 2),
        routeId: route,
        kind: "trunk",
        path: [p(0, 0, 2950), p(1000, 0, 2950)],
        drillPoints: [],
      },
      {
        id: segmentId(route, "trunk", 1),
        routeId: route,
        kind: "trunk",
        path: [p(0, 0, 2950), p(0, 500, 2950)],
        drillPoints: [],
        pinned: true,
      },
    ],
  });
  await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
  return folder;
}

describe("accepted-result tier", () => {
  it("round-trips every accepted-result object byte-identically, sorted by ID", async () => {
    const folder = await folderWithResults();
    await (await openProject(folder)).save();
    const saved = await text(folder, "plan.json");
    await (await openProject(folder)).save();
    expect(await text(folder, "plan.json")).toBe(saved);

    const json = JSON.parse(saved);
    for (const key of ["walls", "boxes", "circuits", "switchedOutputs", "cables", "routes", "segments"]) {
      expect(json[key].length, key).toBeGreaterThan(0);
    }
    expect(json.walls.map((w: { id: string }) => w.id)).toEqual([
      "wall:wall-face-1:wall-face-2",
      "wall:wall-face-3",
    ]);
    expect(json.segments.map((s: { id: string }) => s.id.split(":").slice(-1)[0])).toEqual(["1", "2"]);
    expect(json.boxes.map((b: { id: string }) => b.id)).toEqual([box1, box2]);
    const keys = Object.keys(json);
    expect(keys.indexOf("walls")).toBeGreaterThan(keys.indexOf("ruleSet"));
  });

  it("pins Walls by default, Boxes once proposed, and leaves cable runs as Proposals", async () => {
    const project = await openProject(await folderWithResults());
    const { walls, boxes, cables, routes, segments } = project.plan;
    expect(walls.find((w) => w.id === "wall:wall-face-1:wall-face-2")!.pinned).toBe(true);
    expect(walls.find((w) => w.id === "wall:wall-face-3")!.pinned).toBe(false);
    expect(boxes.find((b) => b.id === box2)!.pinned).toBe(true);
    expect(cables[0]!.pinned).toBe(false);
    expect(routes[0]!.pinned).toBe(false);
    expect(segments.filter((s) => s.pinned).map((s) => s.id)).toEqual([
      segmentId(routeId(cableId(ends)), "trunk", 1),
    ]);
  });

  it("keeps an unpinned Room junction box and unpinned runs as last routed across save, open and Snapshot restore", async () => {
    const folder = await folderWithResults();
    const project = await openProject(folder);
    const before = project.plan;
    const snapshot = await project.createSnapshot("Routed");
    await project.restoreSnapshot(snapshot);
    const reopened = await openProject(folder);
    expect(reopened.plan.boxes.find((b) => b.id === box1)!.pinned).toBe(false);
    expect(reopened.plan.segments.find((s) => !s.pinned)!.path).toEqual(
      before.segments.find((s) => !s.pinned)!.path,
    );
    expect(reopened.plan.walls.find((w) => w.id === wallId(["wall-face-3"]))!.pinned).toBe(false);
  });

  it("never writes derived data (Conductors, Joints, Warnings, Route summary, BOM) to plan.json", async () => {
    const folder = await folderWithResults();
    const plan = JSON.parse(await text(folder, "plan.json"));
    Object.assign(plan, { conductors: [{ id: "x" }], joints: [], warnings: [], routeSummary: {}, bom: {} });
    await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
    await (await openProject(folder)).save();
    const json = JSON.parse(await text(folder, "plan.json"));
    for (const key of ["conductors", "joints", "warnings", "routeSummary", "bom"])
      expect(json, key).not.toHaveProperty(key);
    for (const key of ["conductors", "joints", "warnings", "routeSummary", "bom"])
      expect(Plan.shape, key).not.toHaveProperty(key);
  });

  it("lets a derived Warning carry params for the message catalog", () => {
    const warning = {
      ruleId: "check-measurement-off",
      severity: "warning",
      objectIds: [],
      params: { percent: 2.4, levelId: "level-1" },
      message: "Check measurement is 2.4 % off",
    };
    expect(Warning.parse(warning)).toEqual(warning);
    const { params: _params, ...withoutParams } = warning;
    expect(Warning.parse(withoutParams)).toEqual(withoutParams);
  });

  it("refuses a malformed accepted-result object with its JSON path", async () => {
    const folder = await folderWithResults();
    const plan = JSON.parse(await text(folder, "plan.json"));
    plan.cables[0].kind = "jumper";
    plan.walls[0].faceIds = ["a", "b", "c"];
    await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
    await expect(openProject(folder)).rejects.toThrow(/cables\[0\]\.kind/);
    await expect(openProject(folder)).rejects.toThrow(/walls\[0\]\.faceIds/);
  });

  it("refuses a Wall without one span per face", async () => {
    const folder = await folderWithResults();
    await editJson(folder, "plan.json", (plan) => {
      plan.walls[1].spans = [{ fromMm: 0, toMm: 1000 }];
    });
    expect(await planErrors(openProject(folder))).toEqual(["walls[1].spans: needs one span per face"]);
  });

  it.each([
    [
      "walls[0].faceIds[1]",
      (plan: any) => (plan.walls[1].faceIds = ["wall-face-1", "wall-face-9"]),
      "walls[1].faceIds[1]: wall-face-9",
    ],
    ["boxes", (plan: any) => (plan.boxes[0].spaceId = "space-40"), "boxes[0].spaceId: space-40"],
    [
      "circuits",
      (plan: any) => plan.circuits[0].deviceIds.push("device-7"),
      "circuits[0].deviceIds[1]: device-7",
    ],
    [
      "switchedOutputs",
      (plan: any) => (plan.switchedOutputs[0].circuitId = "circuit-9"),
      "switchedOutputs[0].circuitId: circuit-9",
    ],
    ["cables.to", (plan: any) => (plan.cables[0].to = "box:nowhere"), "cables[0].to: box:nowhere"],
    ["cables.type", (plan: any) => (plan.cables[0].type = "nym-none"), "cables[0].type: nym-none"],
    [
      "routes",
      (plan: any) => plan.routes[0].segmentIds.push("segment:ghost"),
      "routes[0].segmentIds[2]: segment:ghost",
    ],
    [
      "segments",
      (plan: any) => (plan.segments[0].routeId = "route:ghost"),
      "segments[0].routeId: route:ghost",
    ],
  ])("refuses a dangling reference in %s", async (_name, break_, expected) => {
    const folder = await folderWithResults();
    const plan = JSON.parse(await text(folder, "plan.json"));
    break_(plan);
    await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
    await expect(openProject(folder)).rejects.toThrow(`${expected} does not exist`);
  });

  it("accepts a Cable that ends at a Device", async () => {
    const folder = await folderWithResults();
    const plan = JSON.parse(await text(folder, "plan.json"));
    plan.cables[0].to = "device-1";
    await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
    await expect(openProject(folder)).resolves.toBeDefined();
  });
});

describe("derived IDs", () => {
  it("gives the same ID for the same inputs and different IDs for different inputs", () => {
    expect(cableId(ends)).toBe(cableId({ ...ends }));
    expect(cableId(ends)).toBe(
      "cable:circuit-3:hub-link:box%3Aspace-1%3Aroom-junction%3A1.5:box%3Aspace-2%3Aroom-junction%3A1.5:1",
    );
    const variants = [
      cableId({ ...ends, circuitId: "circuit-4" }),
      cableId({ ...ends, kind: "feeder" }),
      cableId({ ...ends, from: ends.to, to: ends.from }),
      cableId({ ...ends, parallel: 2 }),
    ];
    expect(new Set([cableId(ends), ...variants]).size).toBe(5);
  });

  it("cannot collide when parts contain the separator", () => {
    expect(deriveId("x", "a:b", "c")).not.toBe(deriveId("x", "a", "b:c"));
    expect(deriveId("x", "a%3Ab", "c")).not.toBe(deriveId("x", "a:b", "c"));
  });

  it("builds readable IDs for Walls, Routes, Segments, Conductors and Joints", () => {
    expect(wallId(["wall-face-9", "wall-face-2"])).toBe("wall:wall-face-2:wall-face-9");
    expect(routeId("cable:circuit-3:feeder:device-1:box-1:1")).toBe(
      "route:circuit-3:feeder:device-1:box-1:1",
    );
    expect(segmentId("route:abc:1", "wall-zone", 2)).toBe("segment:abc:1:wall-zone:2");
    expect(conductorId("cable:abc:1", "traveler", 2)).toBe("conductor:abc:1:traveler:2");
    expect(jointId(box1, "circuit-3")).toBe("joint:box%3Aspace-1%3Aroom-junction%3A1.5:circuit-3:1");
  });

  it("sorts derived IDs naturally and deterministically", () => {
    const ids = [
      "segment:r:trunk:10",
      "segment:r:trunk:2",
      "box:space-10:room-junction:1.5",
      "box:space-2:room-junction:1.5",
      "level-2",
      "level-10",
    ];
    const sorted = [...ids].sort(compareIds);
    expect(sorted).toEqual([
      "box:space-2:room-junction:1.5",
      "box:space-10:room-junction:1.5",
      "level-2",
      "level-10",
      "segment:r:trunk:2",
      "segment:r:trunk:10",
    ]);
    expect([...ids].reverse().sort(compareIds)).toEqual(sorted);
  });
});
