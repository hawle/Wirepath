import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  circuitWiring,
  createMemoryFolder,
  createProject,
  isPlacedBox,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The user's edits to the wiring: reorder boxes and chain devices, split a chain, place and remove
 * a box (PRD #172 stories 20 and 22). Same house as wiring.test.ts: one Level, rooms A (space-2,
 * x 0..3000) and B (space-3, x 3200..7200), exterior faces wall-face-9..12, Outdoor is space-1.
 */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  const rect = (x0: number, x1: number, y0: number, y1: number) => [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
    { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
    { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0, 3000, 0, 3000), ...rect(3200, 7200, 0, 3000), ...rect(-300, 7500, -300, 3300)],
  });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 1500, y: 1500 }, name: "A" });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 5200, y: 1500 }, name: "B" });
  base = deepFreeze(plan);
});

const A = "space-2";
const B = "space-3";
const boxOf = (space: string, crossSection: number | "any") => `box:${space}:room-junction:${crossSection}`;
const A_BOX = boxOf(A, 2.5);
const B_BOX = boxOf(B, 2.5);

const onFace = (plan: Plan, wallFaceId: string, offsetMm: number, deviceType = "socket") =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });
const wiringOf = (plan: Plan, i = 0) => circuitWiring(plan, plan.circuits[i]!.id)!;

/** A board on A's left wall and sockets: device-2, -3 in A; device-4 in B. */
function sockets(): Plan {
  let plan = applyEdit(base, {
    type: "addOpening",
    wallFaceId: "wall-face-2",
    openingType: "door-90",
    offsetMm: 1050,
  });
  plan = onFace(plan, "wall-face-4", 1500, "board"); // device-1
  plan = onFace(plan, "wall-face-1", 1000); // device-2
  plan = onFace(plan, "wall-face-1", 2500); // device-3
  plan = onFace(plan, "wall-face-5", 1000); // device-4 in B
  return plan;
}

describe("editing the wiring order", () => {
  it("pins a Circuit's order when its boxes are reordered", () => {
    const plan = sockets();
    expect(wiringOf(plan).boxIds).toEqual([A_BOX, B_BOX]);
    const next = applyEdit(plan, {
      type: "moveBox",
      circuitId: plan.circuits[0]!.id,
      boxId: B_BOX,
      index: 0,
    });
    expect(next.circuits[0]!.lockedOrder?.boxIds).toEqual([B_BOX, A_BOX]);
    expect(wiringOf(next).boxIds).toEqual([B_BOX, A_BOX]);
    expect(next.cables.filter((c) => c.kind === "feeder").map((c) => c.to)).toEqual([B_BOX]);
  });

  it("reorders the devices of a chain and pins the order", () => {
    const plan = sockets();
    const c = plan.circuits[0]!.id;
    const before = wiringOf(plan).chains.find((x) => x.boxId === A_BOX)!.deviceIds;
    expect(before).toHaveLength(2);
    const next = applyEdit(plan, {
      type: "moveChainDevice",
      circuitId: c,
      deviceId: before[1]!,
      chain: 0,
      index: 0,
    });
    expect(wiringOf(next).chains.find((x) => x.boxId === A_BOX)!.deviceIds).toEqual([...before].reverse());
    expect(next.circuits[0]!.lockedOrder).toBeDefined();
  });

  it("splits a chain in two at a socket: two chains from the same box", () => {
    const plan = sockets();
    const c = plan.circuits[0]!.id;
    const [first, second] = wiringOf(plan).chains.find((x) => x.boxId === A_BOX)!.deviceIds as [
      string,
      string,
    ];
    const next = applyEdit(plan, { type: "splitChain", circuitId: c, deviceId: second });
    expect(wiringOf(next).chains.filter((x) => x.boxId === A_BOX)).toEqual([
      { boxId: A_BOX, deviceIds: [first] },
      { boxId: A_BOX, deviceIds: [second] },
    ]);
    expect(
      next.cables
        .filter((x) => x.kind === "chain-hop" && x.from === A_BOX)
        .map((x) => x.to)
        .sort(),
    ).toEqual([first, second].sort());
    expect(() => applyEdit(plan, { type: "splitChain", circuitId: c, deviceId: first })).toThrow(/first/);
  });

  it("moves a device across a chain boundary: the first device of a chain joins the end of the one before", () => {
    const plan = sockets();
    const c = plan.circuits[0]!.id;
    const [first, second] = wiringOf(plan).chains.find((x) => x.boxId === A_BOX)!.deviceIds as [
      string,
      string,
    ];
    const split = applyEdit(plan, { type: "splitChain", circuitId: c, deviceId: second });
    const joined = applyEdit(split, {
      type: "moveChainDevice",
      circuitId: c,
      deviceId: second,
      chain: 0,
      index: 1,
    });
    expect(wiringOf(joined).chains.filter((x) => x.boxId === A_BOX)).toEqual([
      { boxId: A_BOX, deviceIds: [first, second] },
    ]);
    // Moved to the front of the other chain: the emptied chain is gone.
    const front = applyEdit(split, {
      type: "moveChainDevice",
      circuitId: c,
      deviceId: second,
      chain: 0,
      index: 0,
    });
    expect(wiringOf(front).chains.filter((x) => x.boxId === A_BOX)).toEqual([
      { boxId: A_BOX, deviceIds: [second, first] },
    ]);
  });

  it("lets the order go back to the proposal", () => {
    const plan = sockets();
    const c = plan.circuits[0]!.id;
    const moved = applyEdit(plan, { type: "moveBox", circuitId: c, boxId: B_BOX, index: 0 });
    expect(applyEdit(moved, { type: "unlockOrder", circuitId: c })).toEqual(plan);
  });

  it("locks the order as it is, which Unlock lets go again", () => {
    const plan = sockets();
    const c = plan.circuits[0]!.id;
    const before = wiringOf(plan);
    const locked = applyEdit(plan, { type: "lockOrder", circuitId: c });
    expect(locked.circuits[0]!.lockedOrder).toEqual({ boxIds: before.boxIds, chains: before.chains });
    expect(wiringOf(locked)).toEqual(before);
    expect(applyEdit(locked, { type: "unlockOrder", circuitId: c })).toEqual(plan);
    expect(() => applyEdit(plan, { type: "lockOrder", circuitId: "circuit-99" })).toThrow(/does not exist/);
  });
});

describe("isPlacedBox", () => {
  it("tells a box the user placed from one the topology proposed", () => {
    expect(isPlacedBox({ id: "box-1" })).toBe(true);
    expect(isPlacedBox({ id: "box-12" })).toBe(true);
    expect(isPlacedBox({ id: "box:space-2:room-junction:1.5" })).toBe(false);
    expect(isPlacedBox({ id: "box-0" })).toBe(false);
  });
});

describe("boxes the user places", () => {
  it("takes the devices of its Space with its cross-section, and Remove returns them", () => {
    const plan = sockets();
    const placed = applyEdit(plan, { type: "addBox", spaceId: A, position: { x: 500, y: 500, z: 2400 } });
    expect(placed.boxes.find((b) => b.id === "box-1")).toMatchObject({
      spaceId: A,
      type: "room-junction",
      crossSectionMm2: 2.5,
      locked: true,
    });
    expect(placed.boxes.map((b) => b.id)).not.toContain(A_BOX);
    expect(wiringOf(placed).boxIds).toEqual(["box-1", B_BOX]);
    const removed = applyEdit(placed, { type: "removeBox", boxId: "box-1" });
    expect(removed.boxes.map((b) => b.id).sort()).toEqual([A_BOX, B_BOX].sort());
    expect(wiringOf(removed).boxIds).toEqual([A_BOX, B_BOX]);
  });

  it("can be placed outdoors, taking the outdoor devices of that Space", () => {
    let plan = onFace(base, "wall-face-4", 1500, "board");
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "socket",
      mount: "exterior-wall",
      wallFaceId: "wall-face-9",
      offsetMm: 1000,
    });
    const outdoor = plan.devices.at(-1)!;
    const outer = plan.spaces.find((s) => s.id === outdoor.spaceId)!;
    expect(outer.kind).toBe("outdoor");
    const placed = applyEdit(plan, {
      type: "addBox",
      spaceId: outer.id,
      position: { x: 1000, y: -300, z: 2000 },
    });
    expect(wiringOf(placed).boxIds).toEqual(["box-1"]);
    expect(wiringOf(placed).chains).toEqual([{ boxId: "box-1", deviceIds: [outdoor.id] }]);
  });

  it("refuses to remove a proposed box, and a Space that does not exist", () => {
    const plan = sockets();
    expect(() => applyEdit(plan, { type: "removeBox", boxId: A_BOX })).toThrow(/placed/);
    expect(() =>
      applyEdit(plan, { type: "addBox", spaceId: "space-99", position: { x: 0, y: 0, z: 0 } }),
    ).toThrow();
  });
});
