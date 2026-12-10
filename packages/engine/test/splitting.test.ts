import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  boardOrder,
  circuitSummary,
  circuitWiring,
  createMemoryFolder,
  createProject,
  derive,
  type Plan,
  type RoomType,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Circuit splitting (#268, PRD #256 stories 41–49): a Circuit group's devices fill Circuits room by
 * room in Feeder / Hub link order from the board, by the Outlet limit and the assessed load; splits
 * are sticky across edits, keep every lock, and Re-optimize splits again from scratch.
 */

/**
 * Four 3000 x 3000 rooms in a row (space-2 at x 0, space-3 at 4000, space-4 at 8000, space-5 at
 * 12000), room i's faces wall-face-(4i-3)…(4i): top, right, bottom, left. The main board (device-1)
 * is on room 1's left wall, so the Feeder / Hub link order is room 1, 2, 3, 4.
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
    faces: [...rect(0), ...rect(4000), ...rect(8000), ...rect(12000)],
  });
  for (const x of [1500, 5500, 9500, 13500])
    plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x, y: 1500 }, name: "Room" });
  for (let i = 0; i < 4; i++)
    plan = applyEdit(plan, {
      type: "setRoomTypeAndName",
      spaceId: `space-${i + 2}`,
      roomType: "bedroom",
      name: `Bed ${i + 1}`,
    });
  plan = applyEdit(plan, {
    type: "addDevice",
    deviceType: "board",
    mount: "wall",
    wallFaceId: "wall-face-4",
    offsetMm: 1500,
  });
  base = deepFreeze(plan);
});

/** Room i's top face, then its right, bottom and left. */
const faceOf = (room: number, side = 0) => `wall-face-${4 * room - 3 + side}`;

/** Add `n` sockets along room `room`'s top face (then its other faces), with overrides. */
function sockets(plan: Plan, room: number, n: number, overrides?: Record<string, unknown>): Plan {
  let next = plan;
  // Each new socket takes the room's next free slot: five along each face.
  const faces = [0, 1, 2, 3].map((side) => faceOf(room, side));
  const taken = plan.devices.filter(
    (d) => d.type === "socket" && d.mount !== "ceiling" && faces.includes(d.wallFaceId),
  ).length;
  for (let i = taken; i < taken + n; i++) {
    next = applyEdit(next, {
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: faces[Math.floor(i / 5)]!,
      offsetMm: 400 + (i % 5) * 500,
    });
    if (overrides !== undefined)
      next = applyEdit(next, {
        type: "updateDevice",
        deviceId: next.devices.at(-1)!.id,
        changes: { overrides },
      });
  }
  return next;
}

const roomOf = (plan: Plan, deviceId: string) =>
  plan.spaces.find((s) => s.id === plan.devices.find((d) => d.id === deviceId)!.spaceId)!.name;

/** Each Circuit in board order: "S1 Sockets – Bedrooms (1): Bed 1 ×3, Bed 2 ×3". */
function circuitsOf(plan: Plan): string[] {
  return boardOrder(plan).map((c) => {
    const counts = new Map<string, number>();
    for (const id of c.deviceIds) counts.set(roomOf(plan, id), (counts.get(roomOf(plan, id)) ?? 0) + 1);
    const rooms = [...counts].map(([room, n]) => `${room} ×${n}`).join(", ");
    return `${c.label} ${circuitSummary(plan, c.id)!.name}: ${rooms}`;
  });
}

const idsOn = (plan: Plan, label: string) => boardOrder(plan).find((c) => c.label === label)!.deviceIds;

describe("Limits", () => {
  it("splits a socket Circuit over 6 Outlets, room by room from the board; a 2-gang Socket counts 2", () => {
    let plan = sockets(base, 3, 2); // added first, but the farthest from the board
    plan = sockets(plan, 1, 3);
    plan = sockets(plan, 2, 1);
    plan = sockets(plan, 2, 1, { gangs: 2 }); // Bed 2: 1 + 2 Outlets
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3, Bed 2 ×2",
      "S2 Sockets – Bedrooms (2): Bed 3 ×2",
    ]);
  });

  it("splits any Circuit whose assessed load is over A × 230 V × 0.8", () => {
    // 2000 W sockets count 1000 W each at the 0.5 factor; B16 holds 2944 W, so two rooms of one.
    let plan = base;
    for (const room of [1, 2, 3, 4]) plan = sockets(plan, room, 1, { designLoadW: 2000 });
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×1, Bed 2 ×1",
      "S2 Sockets – Bedrooms (2): Bed 3 ×1, Bed 4 ×1",
    ]);
  });

  it("splits lights by load only, however many there are", () => {
    let plan = base;
    for (const room of [1, 2, 3, 4])
      for (const x of [500, 1000, 1500, 2000, 2500, 2800, 700, 1200])
        plan = applyEdit(plan, {
          type: "addDevice",
          deviceType: "light-ceiling",
          mount: "ceiling",
          levelId: "level-1",
          position: { x: (room - 1) * 4000 + x, y: 1500 },
        });
    // 32 lights × 60 W = 1920 W, over B10's 1840 W: the fourth room starts a second Circuit.
    expect(circuitsOf(plan)).toEqual([
      "L1 Lighting – Bedrooms (1): Bed 1 ×8, Bed 2 ×8, Bed 3 ×8",
      "L2 Lighting – Bedrooms (2): Bed 4 ×8",
    ]);
  });

  it("splits a room over the limit on its own along its Socket chain order", () => {
    // Its chain order with room for all 8, then the limit back at 6.
    let plan = applyEdit(base, {
      type: "setRuleNumber",
      key: "outlets-per-circuit.maxOutletsGeneral",
      value: 8,
    });
    plan = sockets(plan, 1, 8);
    const chain = circuitWiring(plan, plan.circuits[0]!.id)!.chains.flatMap((c) => c.deviceIds);
    plan = applyEdit(plan, {
      type: "setRuleNumber",
      key: "outlets-per-circuit.maxOutletsGeneral",
      value: null,
    });
    expect(idsOn(plan, "S1")).toEqual([...chain.slice(0, 6)].sort(byNumber));
    expect(idsOn(plan, "S2")).toEqual([...chain.slice(6)].sort(byNumber));
  });

  it("never splits a dedicated Circuit, even over its breaker", () => {
    const plan = applyEdit(base, {
      type: "addDevice",
      deviceType: "washing-machine",
      mount: "wall",
      wallFaceId: faceOf(1),
      offsetMm: 1000,
    });
    const heavy = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { overrides: { designLoadW: 9000 } },
    });
    expect(heavy.circuits).toHaveLength(1);
    expect(heavy.circuits[0]!.deviceIds).toEqual(["device-2"]);
  });
});

const byNumber = (a: string, b: string) => Number(a.split("-")[1]) - Number(b.split("-")[1]);

describe("Sticky splits", () => {
  /** Bed 1 ×3 + Bed 2 ×3 on S1, Bed 3 ×2 on S2. */
  const split = () => sockets(sockets(sockets(base, 1, 3), 2, 3), 3, 2);

  it("keeps devices on their Circuit while it is within limits, and never merges Circuits", () => {
    let plan = split();
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3, Bed 2 ×3",
      "S2 Sockets – Bedrooms (2): Bed 3 ×2",
    ]);
    const ids = plan.circuits.map((c) => c.id);
    // Bed 2's sockets go: everything would fit on one Circuit, but S2 stays.
    plan = applyEdit(plan, {
      type: "deleteDevices",
      deviceIds: idsOn(plan, "S1").filter((id) => roomOf(plan, id) === "Bed 2"),
    });
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3",
      "S2 Sockets – Bedrooms (2): Bed 3 ×2",
    ]);
    expect(plan.circuits.map((c) => c.id)).toEqual(ids);
  });

  it("drops a proposed Circuit once it is emptied, and the name loses its number", () => {
    let plan = split();
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: idsOn(plan, "S2") });
    expect(circuitsOf(plan)).toEqual(["S1 Sockets – Bedrooms: Bed 1 ×3, Bed 2 ×3"]);
  });

  it("drops an emptied proposed Circuit even when its breaker is Locked", () => {
    let plan = split();
    const s2 = boardOrder(plan).find((c) => c.label === "S2")!;
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId: s2.id, curve: "B", ratingA: 10 });
    expect(plan.circuits.find((c) => c.id === s2.id)!.lockedFields).toEqual(["breaker"]);
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: idsOn(plan, "S2") });
    expect(circuitsOf(plan)).toEqual(["S1 Sockets – Bedrooms: Bed 1 ×3, Bed 2 ×3"]);
    expect(plan.circuits.some((c) => c.id === s2.id)).toBe(false);
  });

  it("puts a new device on its room's Circuit", () => {
    let plan = split();
    plan = sockets(plan, 3, 1);
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3, Bed 2 ×3",
      "S2 Sockets – Bedrooms (2): Bed 3 ×3",
    ]);
  });

  it("puts a new device in a split room on the room's last Circuit in chain order", () => {
    let plan = sockets(base, 1, 8); // 6 on S1, 2 on S2
    plan = sockets(plan, 1, 1);
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×6",
      "S2 Sockets – Bedrooms (2): Bed 1 ×3",
    ]);
  });

  it("puts a room new to the group on the nearest Circuit with room left", () => {
    let plan = split();
    plan = sockets(plan, 4, 2); // beside Bed 3, on S2 (S1 is full)
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3, Bed 2 ×3",
      "S2 Sockets – Bedrooms (2): Bed 3 ×2, Bed 4 ×2",
    ]);
  });

  it("splits the group again when the new room fits on no Circuit", () => {
    let plan = sockets(sockets(base, 1, 6), 2, 6); // S1 Bed 1, S2 Bed 2, both full
    plan = sockets(plan, 3, 1);
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×6",
      "S2 Sockets – Bedrooms (2): Bed 2 ×6",
      "S3 Sockets – Bedrooms (3): Bed 3 ×1",
    ]);
  });

  it("splits a Circuit again when it goes over, and only its group", () => {
    let plan = split();
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position: { x: 1500, y: 1500 },
    });
    const lights = plan.circuits.find((c) => circuitSummary(plan, c.id)!.feeds === "lights")!;
    // A 2-gang socket in Bed 1 puts S1 over (8 Outlets): Bed 1 then fills S1, Bed 2 and Bed 3 S2.
    plan = sockets(plan, 1, 1, { gangs: 2 });
    expect(circuitsOf(plan)).toEqual([
      "L1 Lighting – Bedrooms: Bed 1 ×1",
      "S1 Sockets – Bedrooms (1): Bed 1 ×4",
      "S2 Sockets – Bedrooms (2): Bed 2 ×3, Bed 3 ×2",
    ]);
    expect(plan.circuits.find((c) => c.id === lights.id)).toEqual(lights);
  });

  it("splits only the Circuit that goes over: what it sheds joins the nearest with room, none merge", () => {
    let plan = sockets(sockets(sockets(base, 1, 6), 2, 6), 3, 1); // S1 Bed 1, S2 Bed 2, S3 Bed 3
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: idsOn(plan, "S2").slice(1) });
    // A split afresh would put Bed 2 and Bed 3 on one Circuit; S3 stays as it is.
    plan = sockets(plan, 1, 1);
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×6",
      "S2 Sockets – Bedrooms (2): Bed 2 ×1, Bed 1 ×1",
      "S3 Sockets – Bedrooms (3): Bed 3 ×1",
    ]);
  });

  it("sheds onto new Circuits when no Circuit has room left", () => {
    let plan = sockets(sockets(base, 1, 6), 2, 6); // S1 Bed 1, S2 Bed 2, both full
    plan = sockets(plan, 1, 1, { gangs: 2 }); // last in Bed 1's chain order
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×6",
      "S2 Sockets – Bedrooms (2): Bed 2 ×6",
      "S3 Sockets – Bedrooms (3): Bed 1 ×1",
    ]);
  });

  it("splits a group again when its breaker is lowered (B16 to B10)", () => {
    // 1000 W sockets count 500 W: five fit on B16 (2944 W), three on B10 (1840 W).
    let plan = base;
    for (const room of [1, 2, 3, 4, 1]) plan = sockets(plan, room, 1, { designLoadW: 1000 });
    expect(circuitsOf(plan)).toEqual(["S1 Sockets – Bedrooms: Bed 1 ×2, Bed 2 ×1, Bed 3 ×1, Bed 4 ×1"]);
    const group = plan.circuits[0]!.groupId!;
    plan = applyEdit(plan, { type: "setCircuitGroupBreaker", groupId: group, ratingA: 10 });
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×2, Bed 2 ×1",
      "S2 Sockets – Bedrooms (2): Bed 3 ×1, Bed 4 ×1",
    ]);
    expect(plan.circuits.map((c) => c.breaker.ratingA)).toEqual([10, 10]);
  });
});

describe("Locks", () => {
  it("keeps a Locked device where it is, counting toward its Circuit's limit", () => {
    let plan = sockets(sockets(sockets(base, 1, 3), 2, 3), 3, 2);
    const s1 = boardOrder(plan)[0]!.id;
    // Bed 3's two sockets dragged onto S1 put it at 8 Outlets: the group splits around them.
    plan = applyEdit(plan, { type: "moveDevices", deviceIds: idsOn(plan, "S2"), circuitId: s1 });
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3, Bed 3 ×2",
      "S2 Sockets – Bedrooms (2): Bed 2 ×3",
    ]);
  });

  it("never fills a Circuit the user added", () => {
    let plan = sockets(base, 1, 3);
    const groupId = plan.circuits[0]!.groupId!;
    plan = applyEdit(plan, { type: "addCircuit", kind: "sockets", name: "Spare", groupId });
    plan = sockets(plan, 2, 5);
    expect(circuitsOf(plan)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3",
      "S2 Spare: ",
      "S3 Sockets – Bedrooms (2): Bed 2 ×5",
    ]);
  });

  it("keeps a Locked Switched output's lights on one Circuit", () => {
    // 600 W lights: three fit on B10 (1840 W). One switch in Bed 2 turns on Bed 2's and Bed 3's.
    let plan = base;
    for (const room of [1, 2, 3, 3])
      plan = applyEdit(plan, {
        type: "addDevice",
        deviceType: "light-ceiling",
        mount: "ceiling",
        levelId: "level-1",
        position: { x: (room - 1) * 4000 + (plan.devices.length % 2 === 0 ? 1000 : 2000), y: 1500 },
      });
    plan = applyEdit(plan, {
      type: "batch",
      edits: plan.devices
        .filter((d) => d.type === "light-ceiling")
        .map((d) => ({ type: "updateDevice", deviceId: d.id, changes: { overrides: { designLoadW: 600 } } })),
    });
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "switch",
      mount: "wall",
      wallFaceId: faceOf(2),
      offsetMm: 300,
    });
    const sw = plan.devices.at(-1)!.id;
    const bed2 = plan.devices.filter((d) => d.type === "light-ceiling" && roomOf(plan, d.id) === "Bed 2");
    const bed3 = plan.devices.filter((d) => d.type === "light-ceiling" && roomOf(plan, d.id) === "Bed 3");
    plan = applyEdit(plan, {
      type: "setSwitchLink",
      deviceId: sw,
      gang: 1,
      lightIds: [...bed2, bed3[0]!].map((d) => d.id),
    });
    // Without the link Bed 1 + Bed 2 + one Bed 3 light would fill L1; the linked lights stay together.
    plan = applyEdit(plan, { type: "resplitCircuits" });
    const circuitOfLight = (id: string) => plan.circuits.find((c) => c.deviceIds.includes(id))!.id;
    expect(circuitOfLight(bed2[0]!.id)).toBe(circuitOfLight(bed3[0]!.id));
  });

  it("never splits a Circuit with a Locked wiring order, and raises Locked order over its limit", () => {
    let plan = sockets(base, 1, 5);
    const circuitId = plan.circuits[0]!.id;
    const second = circuitWiring(plan, circuitId)!.chains[0]!.deviceIds[1]!;
    plan = applyEdit(plan, { type: "splitChain", circuitId, deviceId: second });
    plan = sockets(plan, 1, 2);
    expect(circuitsOf(plan)).toEqual(["S1 Sockets – Bedrooms: Bed 1 ×7"]);
    expect(plan.circuits[0]!.lockedOrder).toBeDefined();
    const warning = derive(plan).warnings.find((w) => w.ruleId === "locked-order-over-limit");
    expect(warning).toMatchObject({ severity: "warning", objectIds: [circuitId] });
    expect(warning!.message).toBe("S1's Locked order is over its limit: 7 of 6 Outlets");
    // Re-optimize keeps it whole too.
    expect(circuitsOf(applyEdit(plan, { type: "resplitCircuits" }))).toEqual([
      "S1 Sockets – Bedrooms: Bed 1 ×7",
    ]);
  });
});

describe("Groups and names", () => {
  const roomsOf = async (types: RoomType[]) =>
    types.reduce(
      (plan, roomType, i) =>
        applyEdit(plan, {
          type: "setRoomTypeAndName",
          spaceId: `space-${i + 2}`,
          roomType,
          name: `${roomType} ${i + 1}`,
        }),
      base,
    );

  it("puts two bathrooms on one wet-room Circuit, and the kitchen on Sockets – Kitchen", async () => {
    let plan = await roomsOf(["bathroom", "bathroom", "kitchen", "bedroom"]);
    for (const room of [1, 2, 3]) plan = sockets(plan, room, 1);
    expect(boardOrder(plan).map((c) => circuitSummary(plan, c.id)!.name)).toEqual([
      "Sockets – Kitchen",
      "Sockets – Bathroom",
    ]);
  });

  it("never changes a typed name; codes stay in board order", () => {
    let plan = sockets(base, 1, 8);
    plan = applyEdit(plan, { type: "renameCircuit", circuitId: boardOrder(plan)[1]!.id, name: "Desk" });
    plan = sockets(plan, 2, 1);
    expect(circuitsOf(plan)).toEqual(["S1 Sockets – Bedrooms: Bed 1 ×6", "S2 Desk: Bed 1 ×2, Bed 2 ×1"]);
  });
});

describe("Re-optimize", () => {
  it("splits every group again from scratch, keeping the locks", () => {
    let plan = sockets(sockets(sockets(base, 1, 3), 2, 3), 3, 2);
    plan = applyEdit(plan, {
      type: "deleteDevices",
      deviceIds: idsOn(plan, "S1").filter((id) => roomOf(plan, id) === "Bed 2"),
    });
    expect(plan.circuits).toHaveLength(2);
    const again = applyEdit(plan, { type: "resplitCircuits" });
    expect(circuitsOf(again)).toEqual(["S1 Sockets – Bedrooms: Bed 1 ×3, Bed 3 ×2"]);
    // A second Re-optimize changes nothing, and the plain topology keeps it.
    expect(applyEdit(again, { type: "resplitCircuits" })).toBe(again);
    expect(applyEdit(again, { type: "setProjectName", name: "Other" }).circuits).toBe(again.circuits);
  });

  it("splits a Circuit with a Waypoint on a cable again too; the Waypoint left without a cable warns", () => {
    let plan = sockets(sockets(sockets(base, 1, 3), 2, 3), 3, 2);
    plan = applyEdit(plan, {
      type: "deleteDevices",
      deviceIds: idsOn(plan, "S1").filter((id) => roomOf(plan, id) === "Bed 2"),
    });
    const s2 = boardOrder(plan)[1]!.id;
    const feeder = plan.cables.find((c) => c.circuitId === s2 && c.kind === "feeder")!;
    plan = applyEdit(plan, {
      type: "addWaypoints",
      cableIds: [feeder.id],
      position: { x: 6000, y: 1500, z: 3000 },
    });
    const again = applyEdit(plan, { type: "resplitCircuits" });
    expect(circuitsOf(again)).toEqual(["S1 Sockets – Bedrooms: Bed 1 ×3, Bed 3 ×2"]);
    expect(again.waypoints).toHaveLength(1);
    expect(again.cables.some((c) => c.id === again.waypoints[0]!.cableId)).toBe(false);
    expect(derive(again).warnings.filter((w) => w.ruleId === "waypoint-has-no-cable")).toMatchObject([
      { objectIds: [again.waypoints[0]!.id] },
    ]);
  });

  it("never splits a Circuit with a Locked wiring order", () => {
    let plan = sockets(sockets(sockets(base, 1, 3), 2, 3), 3, 2);
    plan = applyEdit(plan, {
      type: "deleteDevices",
      deviceIds: idsOn(plan, "S1").filter((id) => roomOf(plan, id) === "Bed 2"),
    });
    const s2 = boardOrder(plan)[1]!;
    const box = circuitWiring(plan, s2.id)!.boxIds[0]!;
    plan = applyEdit(plan, { type: "moveBox", circuitId: s2.id, boxId: box, index: 0 });
    expect(plan.circuits.find((c) => c.id === s2.id)!.lockedOrder).toBeDefined();
    const again = applyEdit(plan, { type: "resplitCircuits" });
    expect(circuitsOf(again)).toEqual([
      "S1 Sockets – Bedrooms (1): Bed 1 ×3",
      "S2 Sockets – Bedrooms (2): Bed 3 ×2",
    ]);
  });
});

describe("Determinism", () => {
  const normal = (plan: Plan) =>
    [...plan.circuits]
      .map((c) => ({ ...c, deviceIds: [...c.deviceIds].sort(byNumber) }))
      .sort((a, b) => byNumber(a.id, b.id));
  const shuffled = <T>(items: readonly T[]) => [...items].reverse();

  it("gives the same split twice and from shuffled input", () => {
    let plan = sockets(sockets(sockets(sockets(base, 3, 4), 1, 5), 2, 4), 4, 3);
    const once = applyEdit(plan, { type: "resplitCircuits" });
    const twice = applyEdit(plan, { type: "resplitCircuits" });
    expect(twice).toEqual(once);
    plan = {
      ...plan,
      devices: shuffled(plan.devices),
      spaces: shuffled(plan.spaces),
      circuits: shuffled(plan.circuits),
      boxes: shuffled(plan.boxes),
    };
    expect(normal(applyEdit(plan, { type: "resplitCircuits" }))).toEqual(normal(once));
  });
});
