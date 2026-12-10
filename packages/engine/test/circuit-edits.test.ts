import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  boardOrder,
  circuitSummary,
  createMemoryFolder,
  createProject,
  suggestedCircuits,
  type Plan,
  type RoomType,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

/** One Level with three 3000 x 3000 rooms in a row: space-2, space-3, space-4 (wall-face-1, -5, -9 are their tops). */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  const rect = (x0: number) => [
    { a: { x: x0, y: 0 }, b: { x: x0 + 3000, y: 0 } },
    { a: { x: x0 + 3000, y: 0 }, b: { x: x0 + 3000, y: 3000 } },
    { a: { x: x0 + 3000, y: 3000 }, b: { x: x0, y: 3000 } },
    { a: { x: x0, y: 3000 }, b: { x: x0, y: 0 } },
  ];
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0), ...rect(4000), ...rect(8000)],
  });
  for (const x of [1500, 5500, 9500]) {
    plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x, y: 1500 }, name: "Room" });
  }
  base = deepFreeze(plan);
});

const setType = (plan: Plan, i: number, roomType: RoomType) =>
  applyEdit(plan, { type: "setRoomTypeAndName", spaceId: `space-${i}`, roomType, name: roomType });
const onFace = (plan: Plan, wallFaceId: string, deviceType = "socket", offsetMm = 1000) =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });

/** Two bedroom sockets (device-1, device-2) and a kitchen socket (device-3). */
const house = () => {
  let plan = setType(setType(base, 2, "bedroom"), 3, "kitchen");
  plan = onFace(plan, "wall-face-1");
  plan = onFace(plan, "wall-face-1", "socket", 2000);
  return onFace(plan, "wall-face-5");
};
const holding = (plan: Plan, deviceId: string) => plan.circuits.find((c) => c.deviceIds.includes(deviceId))!;
const labelled = (plan: Plan) => boardOrder(plan).map((c) => c.deviceIds.join(" "));

describe("Hand-made Circuits and pins (#177)", () => {
  it("adds a Circuit of a kind, with a group and a name, and keeps it while empty", () => {
    let plan = applyEdit(house(), { type: "addCircuit", kind: "sockets", name: "Sockets office" });
    const added = plan.circuits.find((c) => c.name === "Sockets office")!;
    expect(added.deviceIds).toEqual([]);
    expect(added.groupId).toBeDefined();
    expect(circuitSummary(plan, added.id)).toMatchObject({ feeds: "sockets", name: "Sockets office" });
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: ["device-1", "device-2", "device-3"] });
    expect(plan.circuits.map((c) => c.id)).toEqual([added.id]);
  });

  it("adds a Circuit with devices, which move from their Circuit and are locked", () => {
    const plan = applyEdit(house(), { type: "addCircuit", kind: "sockets", deviceIds: ["device-2"] });
    const mine = holding(plan, "device-2");
    expect(mine.deviceIds).toEqual(["device-2"]);
    expect(mine.lockedDeviceIds).toEqual(["device-2"]);
    expect(holding(plan, "device-1").deviceIds).toEqual(["device-1"]);
  });

  it("moves a device onto another Circuit and pins it there", () => {
    let plan = house();
    const kitchen = holding(plan, "device-3");
    plan = applyEdit(plan, { type: "moveDevices", deviceIds: ["device-1"], circuitId: kitchen.id });
    const now = plan.circuits.find((c) => c.id === kitchen.id)!;
    expect([...now.deviceIds].sort()).toEqual(["device-1", "device-3"]);
    expect(now.lockedDeviceIds).toEqual(["device-1"]);
    plan = onFace(plan, "wall-face-1", "socket", 2500);
    expect(holding(plan, "device-1").id).toBe(kitchen.id);
  });

  it("refuses a move to a Circuit of another kind, or onto a dedicated Circuit", () => {
    let plan = applyEdit(house(), {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position: { x: 1500, y: 1500 },
    });
    expect(() =>
      applyEdit(plan, {
        type: "moveDevices",
        deviceIds: ["device-4"],
        circuitId: holding(plan, "device-1").id,
      }),
    ).toThrow();
    plan = onFace(plan, "wall-face-5", "oven", 500);
    expect(() =>
      applyEdit(plan, {
        type: "moveDevices",
        deviceIds: ["device-1"],
        circuitId: holding(plan, "device-5").id,
      }),
    ).toThrow();
  });

  it("lets new devices still join the group's first Circuit", () => {
    let plan = house();
    const first = holding(plan, "device-1");
    plan = applyEdit(plan, { type: "addCircuit", kind: "sockets", deviceIds: ["device-2"] });
    plan = onFace(plan, "wall-face-1", "socket", 2500);
    expect(plan.circuits.find((c) => c.id === first.id)!.deviceIds).toEqual(["device-1", "device-4"]);
  });

  it("unlocks devices, which return to their suggested Circuit", () => {
    let plan = house();
    const bedroom = holding(plan, "device-1");
    plan = applyEdit(plan, {
      type: "moveDevices",
      deviceIds: ["device-1"],
      circuitId: holding(plan, "device-3").id,
    });
    plan = applyEdit(plan, { type: "unlockDevices", deviceIds: ["device-1"] });
    expect(holding(plan, "device-1").id).toBe(bedroom.id);
  });

  it("goes Back to suggestions: pins cleared, devices back, hand-made Circuits kept", () => {
    let plan = house();
    const suggested = labelled(plan);
    plan = applyEdit(plan, { type: "addCircuit", kind: "sockets", name: "Mine", deviceIds: ["device-1"] });
    plan = applyEdit(plan, { type: "clearCircuitLocks" });
    expect(plan.circuits.flatMap((c) => c.lockedDeviceIds)).toEqual([]);
    expect(labelled(plan).filter((l) => l !== "")).toEqual(suggested);
    expect(plan.circuits.some((c) => c.name === "Mine")).toBe(true);
  });

  it("renames a Circuit, and deletes one the user added", () => {
    let plan = applyEdit(house(), { type: "addCircuit", kind: "sockets", deviceIds: ["device-2"] });
    const mine = holding(plan, "device-2");
    plan = applyEdit(plan, { type: "renameCircuit", circuitId: mine.id, name: "Desk" });
    expect(circuitSummary(plan, mine.id)!.name).toBe("Desk");
    plan = applyEdit(plan, { type: "renameCircuit", circuitId: mine.id, name: "" });
    // Two Circuits of the group go by its name now, so they are numbered (#268).
    expect(circuitSummary(plan, mine.id)!.name).toBe("Sockets – Bedrooms (2)");
    plan = applyEdit(plan, { type: "deleteCircuit", circuitId: mine.id });
    expect(plan.circuits.some((c) => c.id === mine.id)).toBe(false);
    expect(holding(plan, "device-2")).toBeDefined();
    expect(() => applyEdit(plan, { type: "deleteCircuit", circuitId: "circuit-99" })).toThrow();
  });

  it("says where each device is suggested to go", () => {
    let plan = house();
    const bedroom = holding(plan, "device-1");
    plan = applyEdit(plan, {
      type: "moveDevices",
      deviceIds: ["device-1"],
      circuitId: holding(plan, "device-3").id,
    });
    expect(suggestedCircuits(plan).get("device-1")).toBe(bedroom.id);
  });
});
