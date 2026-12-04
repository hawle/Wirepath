import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  boardOrder,
  circuitSummary,
  createMemoryFolder,
  createProject,
  derive,
  proposeTopology,
  type Plan,
  type RoomType,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };

/**
 * A frozen plan with one Level (level-1; its Outdoor area is space-1) and three 3000 x 3000 rooms
 * in a row: space-2 at x 0..3000 (wall-face-1 is its top), space-3 at x 4000..7000 (wall-face-5)
 * and space-4 at x 8000..11000 (wall-face-9). Their types are set per test.
 */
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

/** The base with the three rooms' types set. */
const rooms = (a: RoomType, b: RoomType, c: RoomType = "other"): Plan =>
  [a, b, c].reduce(
    (plan, roomType, i) =>
      applyEdit(plan, { type: "setRoomTypeAndName", spaceId: `space-${i + 2}`, roomType, name: roomType }),
    base,
  );

const ceiling = (plan: Plan, position: Pt, deviceType = "light-ceiling") =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "ceiling", levelId: "level-1", position });
const onFace = (plan: Plan, wallFaceId: string, deviceType = "socket", offsetMm = 1000) =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });

/** Each Circuit as `label: device ids`, in board order. */
const circuitsOf = (plan: Plan) => boardOrder(plan).map((c) => `${c.label}: ${c.deviceIds.join(" ")}`);

describe("Circuits from Circuit groups", () => {
  it("puts every device on its Circuit group's Circuit, by room type", () => {
    let plan = rooms("bedroom", "office", "kitchen");
    plan = ceiling(plan, { x: 1500, y: 1500 }); // device-1, bedroom light
    plan = ceiling(plan, { x: 5500, y: 1500 }); // device-2, office light
    plan = onFace(plan, "wall-face-1", "switch"); // device-3, bedroom switch
    plan = onFace(plan, "wall-face-5"); // device-4, office socket
    plan = ceiling(plan, { x: 9500, y: 1500 }); // device-5, kitchen light
    plan = onFace(plan, "wall-face-9"); // device-6, kitchen socket

    // Bedroom and office share "Lighting – Bedrooms" and "Sockets – Bedrooms"; the kitchen has its
    // own groups. Lights first, then sockets, each in the Circuit group table's order.
    expect(circuitsOf(plan)).toEqual([
      "L1: device-5",
      "L2: device-1 device-2 device-3",
      "S1: device-6",
      "S2: device-4",
    ]);
    const names = boardOrder(plan).map((c) => circuitSummary(plan, c.id)!.name);
    expect(names).toEqual([
      "Lighting – Kitchen/Dining",
      "Lighting – Bedrooms",
      "Sockets – Kitchen counter",
      "Sockets – Bedrooms",
    ]);
    expect(boardOrder(plan).map((c) => circuitSummary(plan, c.id)!.feeds)).toEqual([
      "lights",
      "lights",
      "sockets",
      "sockets",
    ]);
  });

  it("never splits a group by outlet count or load", () => {
    let plan = rooms("bedroom", "bedroom", "office");
    for (const face of ["wall-face-1", "wall-face-2", "wall-face-3", "wall-face-5", "wall-face-9"]) {
      for (const offsetMm of [500, 1000, 1500, 2000, 2500]) plan = onFace(plan, face, "socket", offsetMm);
    }
    expect(plan.circuits).toHaveLength(1);
    expect(plan.circuits[0]!.deviceIds).toHaveLength(25);
  });

  it("keeps a Circuit's id while its devices change, and drops it with its last device", () => {
    let plan = rooms("bedroom", "living");
    plan = ceiling(plan, { x: 1500, y: 1500 });
    const id = plan.circuits[0]!.id;
    plan = ceiling(plan, { x: 1000, y: 1000 });
    expect(plan.circuits.map((c) => c.id)).toEqual([id]);
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: ["device-1", "device-2"] });
    expect(plan.circuits).toEqual([]);
  });

  it("moves a device to the group of its new room", () => {
    let plan = rooms("bedroom", "kitchen");
    plan = ceiling(plan, { x: 1500, y: 1500 });
    expect(circuitSummary(plan, plan.circuits[0]!.id)!.name).toBe("Lighting – Bedrooms");
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { position: { x: 5500, y: 1500 } },
    });
    expect(plan.circuits.map((c) => circuitSummary(plan, c.id)!.name)).toEqual(["Lighting – Kitchen/Dining"]);
  });

  it("leaves a device whose room type no Circuit group covers off every Circuit", () => {
    let plan = rooms("bedroom", "living");
    plan = { ...plan, circuitGroups: plan.circuitGroups.filter((g) => !g.roomTypes.includes("bedroom")) };
    plan = ceiling(plan, { x: 1500, y: 1500 });
    expect(plan.circuits).toEqual([]);
    expect(proposeTopology(plan).circuits).toEqual([]);
  });

  it("keeps a device on its Circuit when its room's type loses its Circuit group", () => {
    let plan = rooms("bedroom", "living");
    plan = ceiling(plan, { x: 1500, y: 1500 });
    const [circuit] = plan.circuits;
    // The group goes from the table (the Circuit loses its groupId), so no group covers bedrooms.
    plan = {
      ...plan,
      circuitGroups: plan.circuitGroups.filter((g) => g.id !== circuit!.groupId),
      circuits: [{ ...circuit!, groupId: undefined }],
    };
    plan = ceiling(plan, { x: 1000, y: 1000 });
    expect(plan.circuits.map((c) => [c.id, c.deviceIds])).toEqual([[circuit!.id, ["device-1"]]]);
  });

  it("keeps a Circuit whose group was deleted in its devices' column", () => {
    let plan = rooms("bedroom", "living");
    plan = ceiling(plan, { x: 1500, y: 1500 });
    plan = ceiling(plan, { x: 1000, y: 1000 });
    const groupId = plan.circuits[0]!.groupId!;
    // Deleting the group unsets the Circuit's groupId (references.ts); its lights stay on it.
    plan = {
      ...plan,
      circuitGroups: plan.circuitGroups.filter((g) => g.id !== groupId),
      circuits: [{ ...plan.circuits[0]!, groupId: undefined }],
    };
    plan = ceiling(plan, { x: 2000, y: 1000 });
    expect(circuitsOf(plan)).toEqual(["L1: device-1 device-2"]);
    expect(circuitSummary(plan, plan.circuits[0]!.id)!.feeds).toBe("lights");
  });

  it("takes the breaker of the Circuit group", () => {
    let plan = rooms("bedroom", "living");
    plan = ceiling(plan, { x: 1500, y: 1500 });
    plan = onFace(plan, "wall-face-1");
    expect(boardOrder(plan).map((c) => c.breaker)).toEqual([
      { curve: "B", ratingA: 10, poles: 1 },
      { curve: "B", ratingA: 16, poles: 1 },
    ]);
    expect(boardOrder(plan).map((c) => circuitSummary(plan, c.id)!.crossSectionMm2)).toEqual([1.5, 2.5]);
  });
});

describe("Dedicated and direct devices", () => {
  it("gives a direct appliance its own Circuit, marked for one cable from the board", () => {
    let plan = rooms("kitchen", "living");
    plan = onFace(plan, "wall-face-1", "oven"); // device-1
    plan = onFace(plan, "wall-face-1", "cooktop", 2000); // device-2, 3-phase
    plan = onFace(plan, "wall-face-1", "socket", 2500); // device-3
    expect(circuitsOf(plan)).toEqual(["S1: device-3", "D1: device-1", "D2: device-2"]);
    const oven = circuitSummary(plan, boardOrder(plan)[1]!.id)!;
    expect(oven).toMatchObject({ feeds: "direct", name: "Oven", phases: 1, crossSectionMm2: 2.5 });
    const cooktop = circuitSummary(plan, boardOrder(plan)[2]!.id)!;
    expect(cooktop).toMatchObject({ feeds: "direct", phases: 3 });
    expect(boardOrder(plan)[2]!.breaker.poles).toBe(3);
  });

  it("feeds a dedicated device that is not direct through its room, on its own Circuit", () => {
    let plan = rooms("laundry", "living");
    plan = onFace(plan, "wall-face-1", "washing-machine");
    expect(circuitSummary(plan, boardOrder(plan)[0]!.id)).toMatchObject({
      feeds: "dedicated",
      name: "Washing machine",
    });
  });

  it("follows the device's dedicated and direct overrides", () => {
    let plan = rooms("living", "bedroom");
    plan = onFace(plan, "wall-face-1"); // device-1
    plan = onFace(plan, "wall-face-1", "socket", 2000); // device-2
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { overrides: { dedicated: true } },
    });
    expect(circuitsOf(plan)).toEqual(["S1: device-1", "D1: device-2"]);
    expect(circuitSummary(plan, boardOrder(plan)[1]!.id)!.feeds).toBe("dedicated");

    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { overrides: { direct: true } },
    });
    expect(circuitSummary(plan, boardOrder(plan)[1]!.id)!.feeds).toBe("direct");

    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { overrides: { dedicated: false, direct: false } },
    });
    expect(circuitsOf(plan)).toEqual(["S1: device-1 device-2"]);
  });

  it("puts the main board on no Circuit", () => {
    let plan = rooms("living", "bedroom");
    plan = onFace(plan, "wall-face-1", "board");
    expect(plan.circuits).toEqual([]);
  });
});

describe("Pins", () => {
  it("keeps a pinned device on its Circuit, against its group", () => {
    let plan = rooms("bedroom", "kitchen");
    plan = onFace(plan, "wall-face-1"); // device-1, bedroom socket
    plan = onFace(plan, "wall-face-5"); // device-2, kitchen socket
    const [kitchen, bedroom] = boardOrder(plan);
    // The user moved the kitchen socket onto the bedroom Circuit (a later ticket's edit).
    plan = {
      ...plan,
      circuits: [
        { ...kitchen!, deviceIds: [] },
        { ...bedroom!, deviceIds: ["device-1", "device-2"], pinnedDeviceIds: ["device-2"] },
      ],
    };
    expect(proposeTopology(plan).circuits.map((c) => [c.id, c.deviceIds])).toEqual([
      [bedroom!.id, ["device-1", "device-2"]],
    ]);

    // A later edit re-proposes, and the pin stays.
    plan = onFace(plan, "wall-face-5", "socket", 2000); // device-3, kitchen socket
    expect(boardOrder(plan).map((c) => [c.deviceIds, c.pinnedDeviceIds])).toEqual([
      [["device-3"], []],
      [["device-1", "device-2"], ["device-2"]],
    ]);
  });

  it("keeps a Circuit's pinned order as it is", () => {
    let plan = rooms("bedroom", "living");
    plan = onFace(plan, "wall-face-1");
    const order = { boxIds: [], chains: [] };
    plan = { ...plan, circuits: [{ ...plan.circuits[0]!, pinnedOrder: order }] };
    plan = onFace(plan, "wall-face-1", "socket", 2000);
    expect(plan.circuits[0]!.pinnedOrder).toEqual(order);
  });

  it("leaves the Plan as it is when the proposal does not change", () => {
    let plan = rooms("bedroom", "living");
    plan = ceiling(plan, { x: 1500, y: 1500 });
    const renamed = applyEdit(plan, { type: "setProjectName", name: "Other" });
    expect(renamed.circuits).toBe(plan.circuits);
  });
});

describe("Board Warnings", () => {
  const ruleIds = (plan: Plan) => derive(plan).warnings.map((w) => w.ruleId);

  it("raises no-main-board without a board, and more-than-one-board with two", () => {
    let plan = rooms("living", "bedroom");
    expect(ruleIds(plan)).toContain("no-main-board");
    plan = onFace(plan, "wall-face-1", "board");
    expect(ruleIds(plan)).not.toContain("no-main-board");
    expect(ruleIds(plan)).not.toContain("more-than-one-board");

    // A second board cannot be placed, but a plan file can hold one.
    const first = plan.devices[0]!;
    const two = { ...plan, devices: [...plan.devices, { ...first, id: "device-9", offsetMm: 2000 }] };
    const warning = derive(two).warnings.find((w) => w.ruleId === "more-than-one-board");
    expect(warning).toMatchObject({ severity: "warning", objectIds: ["device-1", "device-9"] });
    expect(ruleIds(two)).not.toContain("no-main-board");
  });
});
