import { describe, expect, it } from "vitest";
import {
  applyEdit,
  cableId,
  createMemoryFolder,
  createProject,
  openProject,
  roomJunctionBoxId,
  routeId,
  routeLegId,
  type Folder,
} from "../src/index.ts";
import { dec, enc, planErrors, region, text } from "./helpers.ts";

const p3 = (x: number, y: number, z: number) => ({ x, y, z });
const box = roomJunctionBoxId("space-1", 1.5);
const cable = cableId({ circuitId: "circuit-1", kind: "chain-hop", from: box, to: "device-1" });
const route = routeId(cable);

/**
 * A valid plan.json holding one of each routing object (a Room junction box and a user-placed box,
 * a Circuit with a locked order, a locked Switched output, a Cable with its Route, Route legs and a
 * ceiling Waypoint), handed to `break_` to change.
 */
async function folderWith(break_: (plan: any) => void = () => {}): Promise<Folder> {
  const folder = createMemoryFolder();
  await createProject(folder, { name: "House" });
  const plan = JSON.parse(dec.decode((await folder.read("plan.json"))!));
  const wallDevice = (id: string, type: string, offsetMm: number) => ({
    id,
    type,
    spaceId: "space-1",
    mount: "wall",
    wallFaceId: "wall-face-1",
    offsetMm,
    heightMm: 300,
  });
  Object.assign(plan, {
    counters: {
      level: 1,
      space: 2,
      "wall-face": 1,
      device: 4,
      circuit: 1,
      "switched-output": 1,
      box: 1,
      waypoint: 1,
    },
    levels: [
      { id: "level-1", name: "Ground", elevationMm: 0, ceilingHeightMm: 2700, atticCablePlaneMm: 2950 },
    ],
    spaces: [
      {
        id: "space-1",
        levelId: "level-1",
        kind: "room",
        roomType: "living",
        name: "L",
        polygon: region(0, 0, 4000),
      },
      { id: "space-2", levelId: "level-1", kind: "outdoor", roomType: "outdoor", name: "Outdoor" },
    ],
    wallFaces: [{ id: "wall-face-1", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 0, y: 4000 } }],
    devices: [
      wallDevice("device-1", "socket", 500),
      wallDevice("device-2", "socket", 1500),
      {
        id: "device-3",
        type: "light-ceiling",
        spaceId: "space-1",
        mount: "ceiling",
        position: { x: 2000, y: 2000 },
      },
      { ...wallDevice("device-4", "switch", 2500), gangs: 2 },
    ],
    boxes: [
      {
        id: box,
        type: "room-junction",
        position: p3(100, 100, 2400),
        spaceId: "space-1",
        crossSectionMm2: 1.5,
      },
      { id: "box-1", type: "room-junction", position: p3(900, 100, 2400), spaceId: "space-1", locked: true },
    ],
    circuits: [
      {
        id: "circuit-1",
        label: "S1",
        breaker: { curve: "B", ratingA: 16, poles: 1 },
        crossSectionMm2: 2.5,
        deviceIds: ["device-1", "device-2"],
        lockedDeviceIds: [],
        starWiring: false,
        lockedOrder: {
          boxIds: [box, "box-1"],
          chains: [
            { boxId: box, deviceIds: ["device-1"] },
            { boxId: box, deviceIds: ["device-2"] },
          ],
        },
      },
    ],
    switchedOutputs: [
      {
        id: "switched-output-1",
        circuitId: "circuit-1",
        lightIds: ["device-3"],
        switches: [{ deviceId: "device-4", gang: 2 }],
        mode: "travelers",
        locked: true,
      },
    ],
    cables: [
      {
        id: cable,
        type: "nym-j-3x1.5",
        circuitId: "circuit-1",
        kind: "chain-hop",
        from: box,
        to: "device-1",
      },
    ],
    waypoints: [{ id: "waypoint-1", cableId: cable, position: p3(100, 600, 2700), end: "from" }],
    routes: [
      {
        id: route,
        cableId: cable,
        legIds: [routeLegId(route, "attic", 1), routeLegId(route, "drop", 1)],
        waypointIds: ["waypoint-1"],
      },
    ],
    routeLegs: [
      {
        id: routeLegId(route, "attic", 1),
        routeId: route,
        kind: "attic",
        path: [p3(100, 100, 2950), p3(100, 600, 2950)],
      },
      {
        id: routeLegId(route, "drop", 1),
        routeId: route,
        kind: "drop",
        path: [p3(100, 600, 2950), p3(100, 600, 300)],
      },
    ],
  });
  break_(plan);
  await folder.write("plan.json", enc.encode(JSON.stringify(plan)));
  return folder;
}

const opened = async (break_?: (plan: any) => void) => (await openProject(await folderWith(break_))).plan;
const refusal = async (break_: (plan: any) => void) => planErrors(openProject(await folderWith(break_)));
const saved = async (break_?: (plan: any) => void) => {
  const folder = await folderWith(break_);
  await (await openProject(folder)).save();
  return JSON.parse(await text(folder, "plan.json"));
};

describe("routing schema: Route and Route leg", () => {
  it("a Route holds its cable, Route legs and Waypoints only, and round-trips unchanged", async () => {
    const json = await saved();
    expect(json.routes).toEqual([
      {
        id: route,
        cableId: cable,
        legIds: [routeLegId(route, "attic", 1), routeLegId(route, "drop", 1)],
        waypointIds: ["waypoint-1"],
      },
    ]);
    expect(json.routeLegs[0]).toEqual({
      id: routeLegId(route, "attic", 1),
      routeId: route,
      kind: "attic",
      path: [p3(100, 100, 2950), p3(100, 600, 2950)],
    });
  });

  it("drops a Route's locked Trunks and pin, and a Route leg's Trunk, Drill points and pin", async () => {
    const json = await saved((plan) => {
      Object.assign(plan.routes[0], { lockedTrunkIds: ["attic-area-1"], locked: true });
      Object.assign(plan.routeLegs[0], { trunkId: "attic-area-1", drillPoints: [p3(1, 1, 1)], locked: true });
    });
    expect(Object.keys(json.routes[0]).sort()).toEqual(["cableId", "id", "legIds", "waypointIds"]);
    expect(Object.keys(json.routeLegs[0]).sort()).toEqual(["id", "kind", "path", "routeId"]);
  });

  it("knows the Route leg kinds attic, drop, wall-zone and device-stub, and no Trunk or Crossing", async () => {
    for (const kind of ["attic", "drop", "wall-zone", "device-stub"]) {
      expect((await opened((plan) => (plan.routeLegs[0].kind = kind))).routeLegs[0]!.kind).toBe(kind);
    }
    for (const kind of ["trunk", "crossing"]) {
      expect(await refusal((plan) => (plan.routeLegs[0].kind = kind))).toEqual([
        expect.stringMatching(/^routeLegs\[0\]\.kind: /),
      ]);
    }
  });

  it("stores a Route leg path as an integer-mm 3D polyline", async () => {
    expect(await refusal((plan) => (plan.routeLegs[0].path[0].z = 2950.5))).toEqual([
      expect.stringMatching(/^routeLegs\[0\]\.path\[0\]\.z: /),
    ]);
    expect(await refusal((plan) => (plan.routeLegs[0].path = [p3(0, 0, 0)]))).toEqual([
      expect.stringMatching(/^routeLegs\[0\]\.path: /),
    ]);
  });
});

describe("routing schema: dismissed Crossings are gone", () => {
  it("never saves dismissedCrossings", async () => {
    const json = await saved((plan) => {
      plan.dismissedCrossings = [{ id: "crossing-1", atticAreaId: "attic-area-1" }];
    });
    expect(json).not.toHaveProperty("dismissedCrossings");
  });
});

describe("routing schema: Waypoint", () => {
  it("records the cable end of a ceiling Waypoint, and has none otherwise", async () => {
    expect((await opened()).waypoints[0]!.end).toBe("from");
    const plain = await saved((plan) => delete plan.waypoints[0].end);
    expect(plain.waypoints[0]).toEqual({ id: "waypoint-1", cableId: cable, position: p3(100, 600, 2700) });
    expect(await refusal((plan) => (plan.waypoints[0].end = "middle"))).toEqual([
      expect.stringMatching(/^waypoints\[0\]\.end: /),
    ]);
  });

  it("is kept when its cable no longer exists (Waypoint has no cable)", async () => {
    const plan = await opened((p) => {
      p.waypoints[0].cableId = "cable:circuit-1:chain-hop:gone:device-9:1";
    });
    expect(plan.waypoints.map((w) => w.id)).toEqual(["waypoint-1"]);
  });

  it("survives the deletion of the device its cable ran to", async () => {
    const plan = applyEdit(await opened(), { type: "deleteDevices", deviceIds: ["device-1"] });
    expect(plan.cables.map((c) => c.id)).not.toContain(cable);
    expect(plan.routes).toEqual([]);
    expect(plan.waypoints.map((w) => w.id)).toEqual(["waypoint-1"]);
  });
});

describe("routing schema: Box ids", () => {
  it("takes a derived id for a proposed box and a counter id for a box the user placed", async () => {
    expect((await opened()).boxes.map((b) => b.id)).toEqual([box, "box-1"]);
    expect(await refusal((plan) => (plan.boxes[1].id = "box-0"))).toEqual([
      expect.stringMatching(/^boxes\[1\]\.id: /),
    ]);
  });

  it("keeps locked, which defaults to true and can be cleared", async () => {
    const plan = await opened((p) => (p.boxes[1].locked = false));
    expect(plan.boxes.map((b) => b.locked)).toEqual([true, false]);
  });
});

describe("routing schema: a Circuit's locked order", () => {
  it("is absent until locked", async () => {
    const json = await saved((plan) => delete plan.circuits[0].lockedOrder);
    expect(json.circuits[0]).not.toHaveProperty("lockedOrder");
  });

  it("holds the Feeder / Hub link box order and each chain from its box, a split being two chains", async () => {
    expect((await opened()).circuits[0]!.lockedOrder).toEqual({
      boxIds: [box, "box-1"],
      chains: [
        { boxId: box, deviceIds: ["device-1"] },
        { boxId: box, deviceIds: ["device-2"] },
      ],
    });
  });

  it("refuses boxes and devices that do not exist, with their JSON paths", async () => {
    const errors = await refusal((plan) => {
      plan.circuits[0].lockedOrder.boxIds[1] = "box-7";
      plan.circuits[0].lockedOrder.chains[1].boxId = "box-8";
      plan.circuits[0].lockedOrder.chains[1].deviceIds = ["device-2", "device-9"];
    });
    expect(errors).toEqual([
      "circuits[0].lockedOrder.boxIds[1]: box-7 does not exist",
      "circuits[0].lockedOrder.chains[1].boxId: box-8 does not exist",
      "circuits[0].lockedOrder.chains[1].deviceIds[1]: device-9 does not exist",
      "circuits[0].lockedOrder.chains[1].boxId: box-8 is not in the box order",
    ]);
  });

  it("refuses a chain off a box outside the Feeder / Hub link order", async () => {
    expect(await refusal((plan) => (plan.circuits[0].lockedOrder.boxIds = ["box-1"]))).toEqual([
      `circuits[0].lockedOrder.chains[0].boxId: ${box} is not in the box order`,
      `circuits[0].lockedOrder.chains[1].boxId: ${box} is not in the box order`,
    ]);
  });

  it("refuses a device in two chains and a box listed twice", async () => {
    const errors = await refusal((plan) => {
      plan.circuits[0].lockedOrder.boxIds = [box, box];
      plan.circuits[0].lockedOrder.chains[1].deviceIds = ["device-2", "device-1"];
    });
    expect(errors).toEqual([
      `circuits[0].lockedOrder.boxIds: ${box} is listed twice`,
      "circuits[0].lockedOrder.chains: device-1 is in the chains twice",
    ]);
  });

  it("loses a deleted device from its chain and keeps the rest of the order", async () => {
    const plan = applyEdit(await opened(), { type: "deleteDevices", deviceIds: ["device-2"] });
    expect(plan.circuits[0]!.lockedOrder).toEqual({
      boxIds: [box, "box-1"],
      chains: [
        { boxId: box, deviceIds: ["device-1"] },
        { boxId: box, deviceIds: [] },
      ],
    });
  });
});

describe("routing schema: Switched output switch links", () => {
  it("names each switch with its gang, and can be locked", async () => {
    const output = (await opened()).switchedOutputs[0]!;
    expect(output.switches).toEqual([{ deviceId: "device-4", gang: 2 }]);
    expect(output.locked).toBe(true);
    const unlocked = await opened((p) => delete p.switchedOutputs[0].locked);
    expect(unlocked.switchedOutputs[0]!.locked).toBe(false);
  });

  it("a locked link may control no light", async () => {
    const plan = await opened((p) => (p.switchedOutputs[0].lightIds = []));
    expect(plan.switchedOutputs[0]!.lightIds).toEqual([]);
  });

  it("refuses a gang outside 1 to 4, a missing switch, and one gang on two outputs", async () => {
    expect(await refusal((p) => (p.switchedOutputs[0].switches[0].gang = 5))).toEqual([
      expect.stringMatching(/^switchedOutputs\[0\]\.switches\[0\]\.gang: /),
    ]);
    expect(await refusal((p) => (p.switchedOutputs[0].switches[0].deviceId = "device-9"))).toEqual([
      "switchedOutputs[0].switches[0].deviceId: device-9 does not exist",
    ]);
    const twice = await refusal((p) => {
      p.switchedOutputs.push({ ...p.switchedOutputs[0], id: "switched-output-2", lightIds: [] });
    });
    expect(twice).toEqual(["switchedOutputs[1].switches[0]: device-4 gang 2 is on switched-output-1 too"]);
  });

  it("drops the output with its last switch", async () => {
    const plan = applyEdit(await opened(), { type: "deleteDevices", deviceIds: ["device-4"] });
    expect(plan.switchedOutputs).toEqual([]);
  });
});

describe("routing schema: Preferences", () => {
  const defaults = {
    attic: {
      sharedEdgePercent: 40,
      drillPoint: 3000,
      bend45: 150,
      bend90: 300,
      trunkAreaPercent: 50,
      avoidAreaPercent: 1000,
      headroomBelow500Percent: 150,
      headroomBelow1200Percent: 120,
      outsideAreas: "neutral",
      allowCrossings: true,
    },
    room: { sharedEdgePercent: 90, drillPoint: 1500, bend45: 150, bend90: 300 },
  };

  it("a new project has the default routing weights and Wall-zone default", async () => {
    const plan = (await createProject(createMemoryFolder(), { name: "New" })).plan;
    expect(plan.preferences.routingWeights).toEqual(defaults);
    expect(plan.preferences.wallZoneDefault).toBe("vertical+upper");
  });

  it("fills in the defaults when a plan has none", async () => {
    const plan = await opened((p) => {
      delete p.preferences.routingWeights;
      delete p.preferences.wallZoneDefault;
    });
    expect(plan.preferences.routingWeights).toEqual(defaults);
    expect(plan.preferences.wallZoneDefault).toBe("vertical+upper");
  });

  it("fills in the attic settings (outside any area: neutral, Crossings allowed) when a plan has none", async () => {
    const plan = await opened((p) => {
      delete p.preferences.routingWeights.attic.outsideAreas;
      delete p.preferences.routingWeights.attic.allowCrossings;
    });
    expect(plan.preferences.routingWeights).toEqual(defaults);
  });

  it("keeps the attic settings and refuses an unknown one", async () => {
    const plan = await opened((p) => {
      p.preferences.routingWeights.attic.outsideAreas = "keep-out";
      p.preferences.routingWeights.attic.allowCrossings = false;
    });
    expect(plan.preferences.routingWeights.attic).toMatchObject({
      outsideAreas: "keep-out",
      allowCrossings: false,
    });
    expect(await refusal((p) => (p.preferences.routingWeights.attic.outsideAreas = "forbidden"))).toEqual([
      expect.stringMatching(/^preferences\.routingWeights\.attic\.outsideAreas: /),
    ]);
  });

  it("keeps edited weights and refuses fractional ones", async () => {
    const plan = await opened((p) => {
      p.preferences.routingWeights.room.drillPoint = 2500;
      p.preferences.wallZoneDefault = "vertical";
    });
    expect(plan.preferences.routingWeights.room.drillPoint).toBe(2500);
    expect(plan.preferences.wallZoneDefault).toBe("vertical");
    expect(await refusal((p) => (p.preferences.routingWeights.attic.sharedEdgePercent = 0.4))).toEqual([
      expect.stringMatching(/^preferences\.routingWeights\.attic\.sharedEdgePercent: /),
    ]);
  });

  it("keeps a room's own wallZoneMode as the override", async () => {
    const plan = await opened((p) => (p.spaces[0].wallZoneMode = "vertical+lower"));
    expect(plan.spaces[0]).toMatchObject({ wallZoneMode: "vertical+lower" });
  });
});
