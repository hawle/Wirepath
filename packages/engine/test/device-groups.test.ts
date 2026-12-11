import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  boxesAndJoints,
  boxPositions,
  buildRoutingInput,
  createMemoryFolder,
  createProject,
  deviceGroupTarget,
  framePositions,
  PlanInvalidError,
  serializePlan,
  type Plan,
} from "../src/index.ts";
import { validatePlan } from "../src/serialize.ts";
import { deepFreeze } from "./helpers.ts";

/**
 * A frozen plan with one Level (level-1, ceiling 2700) and one room, "Kitchen" (space-2): a
 * 4000 x 3000 rectangle of single faces; wall-face-1 is its top (y = 0, from x 0 to 4000).
 */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
      { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
      { a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 } },
      { a: { x: 0, y: 3000 }, b: { x: 0, y: 0 } },
    ],
  });
  plan = applyEdit(plan, {
    type: "addRoom",
    levelId: "level-1",
    point: { x: 2000, y: 1500 },
    name: "Kitchen",
  });
  base = deepFreeze(plan);
});

/**
 * Place a wall device on wall-face-1 (the catalog height unless given), joining `groupWith`'s group
 * when given; `mount` and `wallFaceId` place it elsewhere.
 */
const place = (
  plan: Plan,
  deviceType: string,
  offsetMm: number,
  extra: {
    groupWith?: string;
    heightMm?: number;
    wallFaceId?: string;
    mount?: "wall" | "exterior-wall";
  } = {},
) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType,
    mount: extra.mount ?? "wall",
    wallFaceId: extra.wallFaceId ?? "wall-face-1",
    offsetMm,
    ...(extra.heightMm === undefined ? {} : { heightMm: extra.heightMm }),
    ...(extra.groupWith === undefined ? {} : { groupWith: extra.groupWith }),
  });

/** Where each device sits: id, type, offset along its face, height. */
const spots = (plan: Plan) =>
  plan.devices.map((d) => (d.mount === "ceiling" ? [d.id] : [d.id, d.type, d.offsetMm, d.heightMm]));

describe("placing a device into a Device group", () => {
  it("puts a socket beside a socket: Horizontal, at its height, one box (71 mm) along the face", () => {
    const plan = place(place(base, "socket", 1000, { heightMm: 400 }), "socket", 1050, {
      groupWith: "device-1",
    });
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 1000, 400],
      ["device-2", "socket", 1071, 400],
    ]);
    expect(plan.deviceGroups).toEqual([
      { id: "device-group-1", arrangement: "horizontal", deviceIds: ["device-1", "device-2"] },
    ]);
  });
});

describe("the device a placed device would join", () => {
  const at = (plan: Plan, offsetMm: number, deviceType = "socket", wallFaceId = "wall-face-1") =>
    deviceGroupTarget(plan, { deviceType, wallFaceId, offsetMm });

  it("is the nearest socket or switch on that face within about 10 cm, centre to centre", () => {
    const plan = place(place(base, "socket", 1000), "switch", 1250);
    expect(at(plan, 1000)).toBe("device-1");
    expect(at(plan, 1100)).toBe("device-1");
    expect(at(plan, 1100, "switch")).toBe("device-1");
    expect(at(plan, 1125)).toBeNull();
    expect(at(plan, 1200)).toBe("device-2");
    expect(at(plan, 1351)).toBeNull();
    expect(at(plan, 1000, "socket", "wall-face-2")).toBeNull();
  });

  it("is any wall device but the main board: a wall light, an appliance", () => {
    const plan = place(place(base, "light-wall", 1000), "boiler", 3000);
    expect(at(plan, 1000, "switch")).toBe("device-1");
    expect(at(plan, 3050, "socket")).toBe("device-2");
    expect(at(place(base, "socket", 1000), 1000, "boiler")).toBe("device-1");
  });

  it("is never the device being moved itself (a dragged device)", () => {
    const plan = place(place(base, "socket", 1000), "socket", 1060);
    const dragged = (offsetMm: number) =>
      deviceGroupTarget(plan, {
        deviceType: "socket",
        wallFaceId: "wall-face-1",
        offsetMm,
        deviceId: "device-2",
      });
    expect(at(plan, 1050)).toBe("device-2");
    expect(dragged(1050)).toBe("device-1");
    expect(dragged(1170)).toBeNull();
  });

  it("is none for the main board, or beside it", () => {
    const plan = place(base, "board", 1000);
    expect(at(plan, 1000)).toBeNull();
    expect(at(place(base, "socket", 1000), 1000, "board")).toBeNull();
  });
});

describe("the positions a member takes", () => {
  it("counts a socket's or switch's gangs, and one box for any other wall device", () => {
    let plan = place(place(base, "socket", 500), "light-wall", 1000);
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { overrides: { gangs: 2 } },
    });
    const [socket, light] = plan.devices;
    expect([boxPositions(plan, socket!), boxPositions(plan, light!)]).toEqual([2, 1]);
    // A frame holds sockets and switches only: a wall light is no frame position.
    expect([framePositions(plan, socket!), framePositions(plan, light!)]).toEqual([2, 0]);
  });
});

describe("the slot a placed device takes", () => {
  it("goes before the first member when placed below the group's middle", () => {
    const plan = place(place(base, "socket", 1000), "socket", 950, { groupWith: "device-1" });
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 1000, 300],
      ["device-2", "socket", 929, 300],
    ]);
    expect(plan.deviceGroups[0]!.deviceIds).toEqual(["device-2", "device-1"]);
  });

  it("puts a switch onto a socket: Vertical, on the socket's line at the switch's own height", () => {
    const plan = place(place(base, "socket", 1000), "switch", 1050, { groupWith: "device-1" });
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 1000, 300],
      ["device-2", "switch", 1000, 1050],
    ]);
    expect(plan.deviceGroups).toEqual([
      { id: "device-group-1", arrangement: "vertical", deviceIds: ["device-1", "device-2"] },
    ]);
  });

  it("takes the nearest free spot one box above or below when its height hits a member's box", () => {
    // A counter socket at 1000 mm: the switch's 1050 mm is within one box (71 mm) of it.
    const plan = place(place(base, "socket", 1000, { heightMm: 1000 }), "switch", 1000, {
      groupWith: "device-1",
    });
    expect(spots(plan)[1]).toEqual(["device-2", "switch", 1000, 1071]);
    // A second switch hits both: one box above the first switch (1142) is nearer than one below
    // the socket (929).
    const third = place(plan, "switch", 1000, { groupWith: "device-2" });
    expect(spots(third)[2]).toEqual(["device-3", "switch", 1000, 1142]);
    // A socket at its own 300 mm hits nothing: it goes there, first from the floor up.
    const fourth = place(third, "socket", 1000, { groupWith: "device-2" });
    expect(spots(fourth)[3]).toEqual(["device-4", "socket", 1000, 300]);
    expect(fourth.deviceGroups[0]!.deviceIds).toEqual(["device-4", "device-1", "device-2", "device-3"]);
  });

  it("counts a member's gangs as positions: one box apart is half of each neighbour", () => {
    let plan = place(base, "socket", 1000);
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { overrides: { gangs: 2 } },
    });
    plan = place(plan, "socket", 1100, { groupWith: "device-1" });
    // (2 + 1) / 2 × 71 = 106.5, rounded to 107.
    expect(spots(plan)[1]).toEqual(["device-2", "socket", 1107, 300]);
  });

  it("joins an existing group by its arrangement, at the end nearer the click", () => {
    let plan = place(place(base, "socket", 1000), "socket", 1050, { groupWith: "device-1" });
    plan = place(plan, "socket", 1100, { groupWith: "device-2" });
    plan = place(plan, "socket", 900, { groupWith: "device-1" });
    expect(spots(plan).map((s) => s[2])).toEqual([1000, 1071, 1142, 929]);
    expect(plan.deviceGroups).toEqual([
      {
        id: "device-group-1",
        arrangement: "horizontal",
        deviceIds: ["device-4", "device-1", "device-2", "device-3"],
      },
    ]);
    // A switch placed onto this Horizontal group joins it side by side too.
    plan = place(plan, "switch", 1200, { groupWith: "device-3" });
    expect(spots(plan)[4]).toEqual(["device-5", "switch", 1213, 300]);
  });

  it("takes a free position: never on top of a device placed apart beside the group", () => {
    // A socket placed apart (Alt) one box after device-1: the after end is taken, so before.
    const besides = place(place(base, "socket", 1000), "socket", 1071);
    const plan = place(besides, "socket", 1050, { groupWith: "device-1" });
    expect(spots(plan)[2]).toEqual(["device-3", "socket", 929, 300]);
    // A switch placed apart at 1050 mm on the socket's line: the next switch goes one box above it.
    const switchApart = place(place(base, "socket", 1000), "switch", 1000);
    const stacked = place(switchApart, "switch", 1000, { groupWith: "device-1" });
    expect(spots(stacked)[2]).toEqual(["device-3", "switch", 1000, 1121]);
    // Both ends taken: refused.
    const boxedIn = place(besides, "socket", 929);
    expect(() => place(boxedIn, "socket", 1050, { groupWith: "device-1" })).toThrow(/no free spot/);
  });

  it("goes to the other end when its end is off the face", () => {
    const plan = place(place(base, "socket", 30), "socket", 0, { groupWith: "device-1" });
    expect(spots(plan)[1]).toEqual(["device-2", "socket", 101, 300]);
  });

  it("refuses a sixth position: a frame holds five", () => {
    let plan = place(base, "socket", 1000);
    for (let n = 1; n < 5; n++) plan = place(plan, "socket", 2000, { groupWith: "device-1" });
    expect(plan.deviceGroups[0]!.deviceIds).toHaveLength(5);
    expect(() => place(plan, "socket", 2000, { groupWith: "device-1" })).toThrow(/frame holds 5 positions/);
    // Every member takes its boxes' positions: a wall light is a sixth too.
    expect(() => place(plan, "light-wall", 2000, { groupWith: "device-1" })).toThrow(
      /frame holds 5 positions/,
    );
  });

  it("counts a wall light's box among the five: four sockets and a light fill a group", () => {
    let plan = place(base, "socket", 1000);
    plan = place(plan, "light-wall", 2000, { groupWith: "device-1" });
    // Another kind starts Vertical; laid side by side, more sockets join along the face.
    plan = applyEdit(plan, {
      type: "setDeviceGroupArrangement",
      groupId: "device-group-1",
      arrangement: "horizontal",
    });
    for (let n = 0; n < 3; n++) plan = place(plan, "socket", 2000, { groupWith: "device-1" });
    expect(plan.deviceGroups[0]!.deviceIds).toHaveLength(5);
    expect(() => place(plan, "socket", 2000, { groupWith: "device-1" })).toThrow(/frame holds 5 positions/);
  });

  it("puts a wall light onto a switch: Vertical, at the light's own height", () => {
    const plan = place(place(base, "switch", 1000), "light-wall", 1000, { groupWith: "device-1" });
    expect(spots(plan)[1]).toEqual(["device-2", "light-wall", 1000, 2000]);
    expect(plan.deviceGroups[0]).toMatchObject({
      arrangement: "vertical",
      deviceIds: ["device-1", "device-2"],
    });
  });

  it("puts an appliance onto a socket, and two wall lights side by side", () => {
    const boiler = place(place(base, "socket", 1000), "boiler", 1000, { groupWith: "device-1" });
    expect(spots(boiler)[1]).toEqual(["device-2", "boiler", 1000, 1800]);
    const lights = place(place(base, "light-wall", 1000), "light-wall", 1050, { groupWith: "device-1" });
    expect(spots(lights)[1]).toEqual(["device-2", "light-wall", 1071, 2000]);
    expect(lights.deviceGroups[0]!.arrangement).toBe("horizontal");
  });

  it("groups exterior-wall devices on an outer face too", () => {
    const outer = applyEdit(base, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: { x: 0, y: -2000 }, b: { x: 3000, y: -2000 } }],
    });
    const socket = place(outer, "socket", 1000, { wallFaceId: "wall-face-5", mount: "exterior-wall" });
    const plan = place(socket, "light-wall", 1000, {
      wallFaceId: "wall-face-5",
      mount: "exterior-wall",
      groupWith: "device-1",
    });
    expect(plan.devices.map((d) => d.mount)).toEqual(["exterior-wall", "exterior-wall"]);
    expect(plan.deviceGroups[0]).toMatchObject({ arrangement: "vertical" });
  });

  it("refuses a device on another face, a height of its own, and the main board", () => {
    const plan = place(base, "socket", 1000);
    expect(() => place(plan, "socket", 1000, { groupWith: "device-1", wallFaceId: "wall-face-2" })).toThrow(
      /not on Wall face/,
    );
    expect(() => place(plan, "socket", 1000, { groupWith: "device-1", heightMm: 500 })).toThrow(/give none/);
    expect(() => place(plan, "board", 1000, { groupWith: "device-1" })).toThrow(/main board/);
  });
});

describe("a Device group's members", () => {
  const pair = () => place(place(base, "socket", 1000), "switch", 1000, { groupWith: "device-1" });

  it("stay separate devices: each has its own Device box, and the router reaches each at its own spot", () => {
    const plan = place(pair(), "socket", 1000, { groupWith: "device-1" });
    const boxes = boxesAndJoints(plan).boxes.filter((b) => b.deviceId !== undefined);
    expect(boxes.map((b) => [b.deviceId, b.count])).toEqual([
      ["device-1", 1],
      ["device-2", 1],
      ["device-3", 1],
    ]);
    const terminals = buildRoutingInput(plan).terminals.filter((t) => t.id.startsWith("device-"));
    expect(terminals.map((t) => [t.id, t.at])).toEqual([
      ["device-1", { x: 1000, y: 0, z: 300 }],
      ["device-2", { x: 1000, y: 0, z: 1050 }],
      ["device-3", { x: 1000, y: 0, z: 371 }],
    ]);
  });

  it("deleting members down to one dissolves the group; the device left stays where it is", () => {
    let plan = place(pair(), "socket", 1000, { groupWith: "device-1" });
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: ["device-2"] });
    expect(plan.deviceGroups[0]!.deviceIds).toEqual(["device-1", "device-3"]);
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: ["device-1"] });
    expect(plan.deviceGroups).toEqual([]);
    expect(spots(plan)).toEqual([["device-3", "socket", 1000, 371]]);
  });

  it("move as one: sliding a member along its face slides the whole group", () => {
    const plan = applyEdit(pair(), {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { offsetMm: 1500 },
    });
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 1500, 300],
      ["device-2", "switch", 1500, 1050],
    ]);
  });

  it("move as one onto another face, each keeping its distance from the moved member", () => {
    let plan = place(place(base, "socket", 1000), "socket", 1100, { groupWith: "device-1" });
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { wallFaceId: "wall-face-2", offsetMm: 500 },
    });
    expect(plan.devices.map((d) => (d.mount === "ceiling" ? null : [d.wallFaceId, d.offsetMm]))).toEqual([
      ["wall-face-2", 429],
      ["wall-face-2", 500],
    ]);
  });

  it("refuse a move that takes any member off the face", () => {
    const plan = place(place(base, "socket", 1000), "socket", 1100, { groupWith: "device-1" });
    expect(() =>
      applyEdit(plan, { type: "updateDevice", deviceId: "device-2", changes: { offsetMm: 50 } }),
    ).toThrow(/not on the Wall face/);
  });

  it("share one height when Horizontal: a new height of one is the height of all", () => {
    const plan = place(place(base, "socket", 1000), "socket", 1100, { groupWith: "device-1" });
    const raised = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { heightMm: 1100 },
    });
    expect(spots(raised).map((s) => s[3])).toEqual([1100, 1100]);
  });

  it("keep their own heights when Vertical, never closer than one box", () => {
    const plan = pair();
    const lower = applyEdit(plan, { type: "updateDevice", deviceId: "device-2", changes: { heightMm: 900 } });
    expect(spots(lower).map((s) => s[3])).toEqual([300, 900]);
    expect(() =>
      applyEdit(plan, { type: "updateDevice", deviceId: "device-2", changes: { heightMm: 350 } }),
    ).toThrow(/hits another device of its Device group/);
    // Moved below the socket, the switch is first from the floor up.
    const below = applyEdit(plan, { type: "updateDevice", deviceId: "device-2", changes: { heightMm: 200 } });
    expect(below.deviceGroups[0]!.deviceIds).toEqual(["device-2", "device-1"]);
  });

  it("are laid out again one box apart when a Horizontal member's gangs change, up to a full frame", () => {
    let plan = place(place(base, "socket", 1000), "socket", 1100, { groupWith: "device-1" });
    plan = place(plan, "socket", 1200, { groupWith: "device-2" });
    const wider = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { overrides: { gangs: 3 } },
    });
    // 1000, then (1 + 3) / 2 × 71 = 142 on, then another 142.
    expect(spots(wider).map((s) => s[2])).toEqual([1000, 1142, 1284]);
    expect(() =>
      applyEdit(plan, { type: "updateDevice", deviceId: "device-2", changes: { overrides: { gangs: 4 } } }),
    ).toThrow(/frame holds 5 positions/);
    // A wall light's box counts too: 3 + 1 + 1 + 1 is past five.
    const lit = place(plan, "light-wall", 1300, { groupWith: "device-3" });
    expect(() =>
      applyEdit(lit, { type: "updateDevice", deviceId: "device-2", changes: { overrides: { gangs: 3 } } }),
    ).toThrow(/frame holds 5 positions/);
  });

  it("keep their group through save and reload, in slot order", () => {
    const plan = place(place(base, "socket", 1000), "socket", 950, { groupWith: "device-1" });
    const reloaded = validatePlan(JSON.parse(serializePlan(plan)));
    expect(reloaded.deviceGroups).toEqual([
      { id: "device-group-1", arrangement: "horizontal", deviceIds: ["device-2", "device-1"] },
    ]);
  });

  it("go with their face: deleting it deletes the members and the group", () => {
    const plan = applyEdit(pair(), { type: "deleteWallFaces", faceIds: ["wall-face-1"] });
    expect(plan.devices).toEqual([]);
    expect(plan.deviceGroups).toEqual([]);
  });
});

describe("a member leaving its Device group", () => {
  const three = () => {
    const plan = place(place(base, "socket", 1000), "socket", 1100, { groupWith: "device-1" });
    return place(plan, "socket", 1200, { groupWith: "device-2" });
  };

  it("is a plain device again where it stands; the others keep their group and their spots", () => {
    const plan = applyEdit(three(), { type: "leaveDeviceGroup", deviceId: "device-2" });
    expect(plan.deviceGroups).toEqual([
      { id: "device-group-1", arrangement: "horizontal", deviceIds: ["device-1", "device-3"] },
    ]);
    expect(spots(plan)).toEqual(spots(three()));
  });

  it("dissolves a group of two: both are plain devices, where they stand", () => {
    const pair = place(place(base, "socket", 1000), "switch", 1000, { groupWith: "device-1" });
    const plan = applyEdit(pair, { type: "leaveDeviceGroup", deviceId: "device-1" });
    expect(plan.deviceGroups).toEqual([]);
    expect(spots(plan)).toEqual(spots(pair));
  });

  it("then moving it moves it alone, in the same undo step when batched", () => {
    const plan = applyEdit(three(), {
      type: "batch",
      edits: [
        { type: "leaveDeviceGroup", deviceId: "device-3" },
        { type: "updateDevice", deviceId: "device-3", changes: { offsetMm: 2000 } },
      ],
    });
    expect(spots(plan).map((s) => s[2])).toEqual([1000, 1071, 2000]);
  });

  it("is refused for a device in no group", () => {
    expect(() =>
      applyEdit(place(base, "socket", 1000), { type: "leaveDeviceGroup", deviceId: "device-1" }),
    ).toThrow(/in no Device group/);
  });
});

describe("a plain device joining a Device group", () => {
  const join = (plan: Plan, deviceId: string, withDeviceId: string, offsetMm: number) =>
    applyEdit(plan, { type: "joinDeviceGroup", deviceId, withDeviceId, offsetMm });

  it("goes onto a device of another kind: a Vertical group, on its line at its own default height", () => {
    const apart = place(place(base, "socket", 1000), "switch", 2000, { heightMm: 1200 });
    const plan = join(apart, "device-2", "device-1", 1050);
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 1000, 300],
      ["device-2", "switch", 1000, 1050],
    ]);
    expect(plan.deviceGroups).toEqual([
      { id: "device-group-1", arrangement: "vertical", deviceIds: ["device-1", "device-2"] },
    ]);
  });

  it("never counts its own box as taken: a socket apart one box along joins where it stands", () => {
    const besides = place(place(base, "socket", 1000), "socket", 1071);
    const plan = join(besides, "device-2", "device-1", 1050);
    expect(spots(plan)).toEqual(spots(besides));
    expect(plan.deviceGroups).toEqual([
      { id: "device-group-1", arrangement: "horizontal", deviceIds: ["device-1", "device-2"] },
    ]);
  });

  it("joins a group from another face, at the end nearer the drop, counting its own gangs", () => {
    let plan = place(place(base, "socket", 1000), "socket", 1100, { groupWith: "device-1" });
    plan = place(plan, "socket", 500, { wallFaceId: "wall-face-2" });
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-3",
      changes: { overrides: { gangs: 2 } },
    });
    const joined = join(plan, "device-3", "device-1", 900);
    // (2 + 1) / 2 × 71 = 106.5, rounded to 107 before device-1.
    expect(joined.devices[2]).toMatchObject({
      wallFaceId: "wall-face-1",
      offsetMm: 893,
      heightMm: 300,
      gangs: 2,
    });
    expect(joined.deviceGroups[0]!.deviceIds).toEqual(["device-3", "device-1", "device-2"]);
  });

  it("is refused for a full frame, a member of a group, itself, and a ceiling device", () => {
    let full = place(base, "socket", 1000);
    for (let n = 1; n < 5; n++) full = place(full, "socket", 2000, { groupWith: "device-1" });
    const plan = place(full, "socket", 3000);
    expect(() => join(plan, "device-6", "device-1", 1300)).toThrow(/frame holds 5 positions/);
    expect(() => join(plan, "device-2", "device-6", 2950)).toThrow(/already in a Device group/);
    expect(() => join(plan, "device-6", "device-6", 3000)).toThrow(/with itself/);
    const lit = applyEdit(plan, {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position: { x: 1000, y: 1000 },
    });
    expect(() => join(lit, "device-7", "device-6", 3000)).toThrow(/only wall devices/);
  });
});

describe("a saved Device group is checked on load", () => {
  /** The errors of a pair grouped as `group` (device-1 a socket on wall-face-1, device-2 as given). */
  const errorsOf = (device2: object, groups: object[]) => {
    const plan = place(base, "socket", 1000);
    const json = JSON.parse(serializePlan(plan));
    json.devices.push({ id: "device-2", type: "socket", spaceId: "space-2", ...device2 });
    json.deviceGroups = groups;
    try {
      validatePlan(json);
      return [];
    } catch (e) {
      return (e as PlanInvalidError).errors;
    }
  };
  const onWall = { mount: "wall", wallFaceId: "wall-face-1", offsetMm: 1071, heightMm: 300 };
  const group = (deviceIds: string[], id = "device-group-1") => ({
    id,
    arrangement: "horizontal",
    deviceIds,
  });

  it("accepts wall devices on one face, each in one group", () => {
    expect(errorsOf(onWall, [group(["device-1", "device-2"])])).toEqual([]);
  });

  it("refuses a group of one, a member that is gone, on another face, on the ceiling or in two groups", () => {
    expect(errorsOf(onWall, [group(["device-1"])])).toEqual([
      "deviceGroups[0].deviceIds: Too small: expected array to have >=2 items",
    ]);
    expect(errorsOf(onWall, [group(["device-1", "device-9"])])).toEqual([
      "deviceGroups[0].deviceIds[1]: device-9 does not exist",
    ]);
    expect(errorsOf({ ...onWall, wallFaceId: "wall-face-2" }, [group(["device-1", "device-2"])])).toEqual([
      "deviceGroups[0]: device-2 is not on wall-face-1 with device-1",
    ]);
    expect(
      errorsOf({ mount: "ceiling", position: { x: 1000, y: 1000 } }, [group(["device-1", "device-2"])]),
    ).toEqual(["deviceGroups[0]: device-2 is not a wall device"]);
    expect(
      errorsOf(onWall, [group(["device-1", "device-2"]), group(["device-2", "device-1"], "device-group-2")]),
    ).toEqual([
      "deviceGroups[1]: device-2 is in device-group-1 too",
      "deviceGroups[1]: device-1 is in device-group-1 too",
    ]);
  });
});

describe("arranging a Device group", () => {
  const horizontal = () => {
    let plan = place(base, "socket", 1000, { heightMm: 400 });
    plan = place(plan, "socket", 1000, { groupWith: "device-1" });
    return place(plan, "socket", 1000, { groupWith: "device-1" });
  };
  const vertical = () =>
    place(place(base, "socket", 1000, { heightMm: 300 }), "switch", 1000, { groupWith: "device-1" });
  const arrange = (plan: Plan, arrangement: "horizontal" | "vertical") =>
    applyEdit(plan, { type: "setDeviceGroupArrangement", groupId: "device-group-1", arrangement });

  it("Vertical puts members on the first member's line, stacking those that collide one box apart", () => {
    const plan = arrange(horizontal(), "vertical");
    expect(plan.deviceGroups[0]).toMatchObject({
      arrangement: "vertical",
      deviceIds: ["device-3", "device-1", "device-2"],
    });
    // The first member in slot order (device-3, at 929) keeps its spot; the rest stack above it.
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 929, 471],
      ["device-2", "socket", 929, 542],
      ["device-3", "socket", 929, 400],
    ]);
  });

  it("Horizontal puts members side by side at the first member's height", () => {
    const plan = arrange(vertical(), "horizontal");
    expect(plan.deviceGroups[0]!.arrangement).toBe("horizontal");
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 1000, 300],
      ["device-2", "switch", 1071, 300],
    ]);
  });

  it("Horizontal is refused past the 5 frame positions", () => {
    let plan = vertical();
    for (const id of ["device-1", "device-2"])
      plan = applyEdit(plan, { type: "updateDevice", deviceId: id, changes: { overrides: { gangs: 3 } } });
    expect(() => arrange(plan, "horizontal")).toThrow(/holds 5 positions/);
    // A wall light above them is a position too: 4 + 1 + 1.
    let lit = applyEdit(vertical(), {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { overrides: { gangs: 4 } },
    });
    lit = place(lit, "light-wall", 1000, { groupWith: "device-1" });
    expect(lit.deviceGroups[0]!.deviceIds).toHaveLength(3);
    expect(() => arrange(lit, "horizontal")).toThrow(/holds 5 positions/);
  });

  it("the arrangement it already has changes nothing", () => {
    const plan = horizontal();
    expect(arrange(plan, "horizontal")).toBe(plan);
  });

  it("changing one member's type changes only that device; a Horizontal group lays out again from its first member", () => {
    const plan = applyEdit(vertical(), {
      type: "setDeviceType",
      deviceId: "device-2",
      deviceType: "socket",
    });
    expect(spots(plan)).toEqual([
      ["device-1", "socket", 1000, 300],
      ["device-2", "socket", 1000, 1050],
    ]);
    let wide = applyEdit(horizontal(), {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { overrides: { gangs: 3 } },
    });
    wide = applyEdit(wide, { type: "setDeviceType", deviceId: "device-2", deviceType: "switch" });
    expect(wide.devices.map((d) => d.type)).toEqual(["socket", "switch", "socket"]);
    expect(wide.devices[0]).toMatchObject({ gangs: 3 });
    expect(wide.devices[1]).not.toHaveProperty("gangs");
  });

  it("a member's type is refused when it is not a wall device type", () => {
    expect(() =>
      applyEdit(vertical(), { type: "setDeviceType", deviceId: "device-2", deviceType: "board" }),
    ).toThrow();
    expect(() =>
      applyEdit(vertical(), { type: "setDeviceType", deviceId: "device-2", deviceType: "light-ceiling" }),
    ).toThrow(/wall/);
  });

  it("Ungroup removes the group and leaves every device where it is", () => {
    const before = horizontal();
    const plan = applyEdit(before, { type: "ungroupDevices", groupId: "device-group-1" });
    expect(plan.deviceGroups).toEqual([]);
    expect(plan.devices).toEqual(before.devices);
  });
});
