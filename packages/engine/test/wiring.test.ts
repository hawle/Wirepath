import { beforeAll, describe, expect, it } from "vitest";
import { applyEdit, circuitWiring, createMemoryFolder, createProject, type Plan } from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };

/**
 * A frozen plan with one Level (level-1, ceiling 2700; its Outdoor area is space-1) and two rooms
 * of type "other" side by side, inside a 300 mm exterior Wall:
 * - space-2 "A", x 0..3000, y 0..3000. Faces: wall-face-1 top (0,0)→(3000,0), wall-face-2 right
 *   (3000,0)→(3000,3000), wall-face-3 bottom (3000,3000)→(0,3000), wall-face-4 left (0,3000)→(0,0).
 * - space-3 "B", x 3200..7200, y 0..3000, behind a 200 mm partition. Faces: wall-face-5 top,
 *   wall-face-6 right, wall-face-7 bottom (7200,3000)→(3200,3000), wall-face-8 left
 *   (3200,3000)→(3200,0), the partner of wall-face-2.
 * - The exterior faces: wall-face-9 top (-300,-300)→(7500,-300), 10 right, 11 bottom, 12 left.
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

const ceiling = (plan: Plan, position: Pt, deviceType = "light-ceiling") =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "ceiling", levelId: "level-1", position });
const onFace = (plan: Plan, wallFaceId: string, offsetMm: number, deviceType = "socket") =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });
/** A door centred `centreMm` along a face (door-90 is 900 wide, door-80 800). */
const door = (plan: Plan, wallFaceId: string, centreMm: number, openingType = "door-90") =>
  applyEdit(plan, {
    type: "addOpening",
    wallFaceId,
    openingType,
    offsetMm: centreMm - (openingType === "door-80" ? 400 : 450),
  });

/** Where each Room junction box is, as `id x,y,z`. */
const boxesOf = (plan: Plan) =>
  plan.boxes.map((b) => `${b.id} ${b.position.x},${b.position.y},${b.position.z}`);

describe("Room junction boxes", () => {
  it("puts a room's box 30 cm below the ceiling above its door, on each room's side", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 1500, y: 1500 });
    plan = ceiling(plan, { x: 5200, y: 1500 });
    expect(boxesOf(plan)).toEqual([`${boxOf(A, 1.5)} 3000,1500,2400`, `${boxOf(B, 1.5)} 3200,1500,2400`]);
    expect(plan.boxes[0]).toEqual({
      id: boxOf(A, 1.5),
      type: "room-junction",
      position: { x: 3000, y: 1500, z: 2400 },
      spaceId: A,
      crossSectionMm2: 1.5,
      pinned: true,
    });
  });

  it("goes over the wider of two doors", () => {
    let plan = door(base, "wall-face-2", 1500, "door-80");
    plan = door(plan, "wall-face-3", 1500);
    plan = ceiling(plan, { x: 1500, y: 1500 });
    expect(boxesOf(plan)).toEqual([`${boxOf(A, 1.5)} 1500,3000,2400`]);
  });

  it("breaks a tie between two doors toward the board", () => {
    let plan = onFace(base, "wall-face-4", 500, "board"); // at (0, 2500)
    plan = door(plan, "wall-face-1", 1500);
    plan = door(plan, "wall-face-3", 1500);
    plan = ceiling(plan, { x: 1500, y: 1500 });
    expect(boxesOf(plan)).toEqual([`${boxOf(A, 1.5)} 1500,3000,2400`]);

    let other = onFace(base, "wall-face-4", 2500, "board"); // at (0, 500)
    other = door(other, "wall-face-1", 1500);
    other = door(other, "wall-face-3", 1500);
    other = ceiling(other, { x: 1500, y: 1500 });
    expect(boxesOf(other)).toEqual([`${boxOf(A, 1.5)} 1500,0,2400`]);
  });

  it("with no door, goes above the middle of the longest Wall face", () => {
    // B is 4000 wide and 3000 deep: its top and bottom faces are the longest; the bottom is nearer the board.
    let plan = onFace(base, "wall-face-4", 500, "board");
    plan = ceiling(plan, { x: 5200, y: 1500 });
    expect(boxesOf(plan)).toEqual([`${boxOf(B, 1.5)} 5200,3000,2400`]);
  });

  it("keeps a proposed box where it was proposed; an unpinned box follows its door", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 1500, y: 1500 });
    const moveDoor = { type: "updateOpening", openingId: "opening-1", changes: { offsetMm: 300 } } as const;
    expect(boxesOf(applyEdit(plan, moveDoor))).toEqual([`${boxOf(A, 1.5)} 3000,1500,2400`]);

    const unpinned: Plan = { ...plan, boxes: plan.boxes.map((b) => ({ ...b, pinned: false })) };
    const follows = applyEdit(unpinned, moveDoor);
    expect(boxesOf(follows)).toEqual([`${boxOf(A, 1.5)} 3000,750,2400`]);
    expect(follows.boxes[0]!.pinned).toBe(false);
  });

  it("gives a room one box per cross-section, or one in all when mixing is allowed", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 1500, y: 1500 });
    plan = onFace(plan, "wall-face-1", 1000);
    // The second beside the first, along the face.
    expect(boxesOf(plan)).toEqual([`${boxOf(A, 1.5)} 3000,1500,2400`, `${boxOf(A, 2.5)} 3000,1700,2400`]);
    expect(plan.boxes.map((b) => b.crossSectionMm2)).toEqual([1.5, 2.5]);

    const mixed = applyEdit(plan, { type: "setPreferences", preferences: { noMixingCrossSections: false } });
    expect(boxesOf(mixed)).toEqual([`${boxOf(A, "any")} 3000,1500,2400`]);
    expect(mixed.boxes[0]!.crossSectionMm2).toBeUndefined();
    expect(mixed.cables.map((c) => c.from)).toEqual([boxOf(A, "any"), boxOf(A, "any")]);
  });

  it("hangs an outdoor device off the box of the room behind its Wall", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "socket",
      mount: "exterior-wall",
      wallFaceId: "wall-face-9",
      offsetMm: 5500, // (5200, -300): outside B
    });
    expect(plan.devices[0]!.spaceId).toBe("space-1");
    expect(boxesOf(plan)).toEqual([`${boxOf(B, 2.5)} 3200,1500,2400`]);
    expect(cablesOf(plan)).toEqual(sorted([`chain-hop ${boxOf(B, 2.5)} → device-1`]));
  });

  it("drops a box with the room's last device of its cross-section", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 1500, y: 1500 });
    plan = onFace(plan, "wall-face-1", 1000);
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: ["device-1"] });
    expect(plan.boxes.map((b) => b.id)).toEqual([boxOf(A, 2.5)]);
  });
});

/** Each Cable as `kind from → to`, sorted (the Plan keeps Cables in id order). */
const cablesOf = (plan: Plan, circuitId?: string) =>
  plan.cables
    .filter((c) => circuitId === undefined || c.circuitId === circuitId)
    .map((c) => `${c.kind} ${c.from} → ${c.to}`)
    .sort();
const sorted = (list: string[]) => [...list].sort();

describe("Wiring order and Cables", () => {
  it("runs the Feeder to the box nearest the board, then Hub links to the next nearest", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = onFace(plan, "wall-face-6", 1500, "board"); // device-1, on B's far wall
    plan = ceiling(plan, { x: 1500, y: 1500 }); // device-2 in A
    plan = ceiling(plan, { x: 5200, y: 1500 }); // device-3 in B
    expect(cablesOf(plan)).toEqual(
      sorted([
        `feeder device-1 → ${boxOf(B, 1.5)}`,
        `hub-link ${boxOf(B, 1.5)} → ${boxOf(A, 1.5)}`,
        `chain-hop ${boxOf(B, 1.5)} → device-3`,
        `chain-hop ${boxOf(A, 1.5)} → device-2`,
      ]),
    );
    expect(plan.cables.find((c) => c.kind === "feeder")).toEqual({
      id: `cable:circuit-1:feeder:device-1:${boxOf(B, 1.5).replaceAll(":", "%3A")}:1`,
      type: "nym-j-3x1.5",
      circuitId: "circuit-1",
      kind: "feeder",
      from: "device-1",
      to: boxOf(B, 1.5),
      pinned: false,
    });
  });

  it("runs a Socket chain round the room's Wall faces from the box", () => {
    let plan = door(base, "wall-face-2", 1500); // A's box at (3000, 1500)
    plan = onFace(plan, "wall-face-1", 2800); // device-1 (2800, 0)
    plan = onFace(plan, "wall-face-3", 400); // device-2 (2600, 3000)
    plan = onFace(plan, "wall-face-4", 500); // device-3 (0, 2500)
    // Straight-line nearest-neighbour would cross the room from device-1 to device-2.
    expect(cablesOf(plan)).toEqual(
      sorted([
        `chain-hop ${boxOf(A, 2.5)} → device-1`,
        "chain-hop device-1 → device-3",
        "chain-hop device-3 → device-2",
      ]),
    );
    expect(plan.cables.every((c) => c.type === "nym-j-3x2.5")).toBe(true);
  });

  it("chains lights nearest-first from the box and gives every switch its switch cable", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 500, y: 1500 }); // device-1
    plan = ceiling(plan, { x: 2000, y: 1500 }); // device-2
    plan = onFace(plan, "wall-face-2", 300, "switch"); // device-3
    expect(cablesOf(plan)).toEqual(
      sorted([
        `switch-cable ${boxOf(A, 1.5)} → device-3`,
        `chain-hop ${boxOf(A, 1.5)} → device-2`,
        "chain-hop device-2 → device-1",
      ]),
    );
  });

  it("starts one Light chain per Switched output", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 500, y: 1500 }); // device-1
    plan = ceiling(plan, { x: 2000, y: 1500 }); // device-2
    plan = onFace(plan, "wall-face-2", 300, "switch"); // device-3
    const output = {
      id: "switched-output-1",
      circuitId: plan.circuits[0]!.id,
      lightIds: ["device-1"],
      switches: [{ deviceId: "device-3", gang: 1 }],
      mode: "travelers" as const,
      pinned: true,
    };
    plan = applyEdit({ ...plan, switchedOutputs: [output] }, { type: "setPreferences", preferences: {} });
    expect(cablesOf(plan)).toEqual(
      sorted([
        `switch-cable ${boxOf(A, 1.5)} → device-3`,
        `chain-hop ${boxOf(A, 1.5)} → device-1`,
        `chain-hop ${boxOf(A, 1.5)} → device-2`,
      ]),
    );
  });

  it("feeds a direct device straight from the board, and a dedicated one through its room's box", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = onFace(plan, "wall-face-4", 1500, "board"); // device-1
    plan = onFace(plan, "wall-face-1", 1000, "oven"); // device-2: direct
    plan = onFace(plan, "wall-face-3", 1000, "washing-machine"); // device-3: dedicated, through the box
    const circuitOf = (id: string) => plan.circuits.find((c) => c.deviceIds.includes(id))!.id;
    expect(cablesOf(plan, circuitOf("device-2"))).toEqual(sorted(["direct device-1 → device-2"]));
    expect(cablesOf(plan, circuitOf("device-3"))).toEqual(
      sorted([`feeder device-1 → ${boxOf(A, 2.5)}`, `chain-hop ${boxOf(A, 2.5)} → device-3`]),
    );
  });

  it("keeps a pinned order: its boxes and chains first, anything new after them", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = onFace(plan, "wall-face-6", 1500, "board"); // device-1, nearer B
    plan = onFace(plan, "wall-face-1", 1000); // device-2 in A
    plan = onFace(plan, "wall-face-3", 1000); // device-3 in A
    plan = onFace(plan, "wall-face-5", 1000); // device-4 in B
    const pinnedOrder = {
      boxIds: [boxOf(A, 2.5), boxOf(B, 2.5)],
      chains: [
        { boxId: boxOf(A, 2.5), deviceIds: ["device-3"] },
        { boxId: boxOf(A, 2.5), deviceIds: ["device-2"] },
      ],
    };
    plan = { ...plan, circuits: [{ ...plan.circuits[0]!, pinnedOrder }] };
    plan = onFace(plan, "wall-face-1", 2500); // device-5 in A, new: joins the last chain
    expect(plan.circuits[0]!.pinnedOrder).toEqual(pinnedOrder);
    expect(cablesOf(plan)).toEqual(
      sorted([
        `feeder device-1 → ${boxOf(A, 2.5)}`,
        `hub-link ${boxOf(A, 2.5)} → ${boxOf(B, 2.5)}`,
        `chain-hop ${boxOf(A, 2.5)} → device-3`,
        `chain-hop ${boxOf(A, 2.5)} → device-2`,
        "chain-hop device-2 → device-5",
        `chain-hop ${boxOf(B, 2.5)} → device-4`,
      ]),
    );
    // Read back from the Cables in the pinned order's shape, ready to pin again.
    expect(circuitWiring(plan, plan.circuits[0]!.id)).toEqual({
      boxIds: [boxOf(A, 2.5), boxOf(B, 2.5)],
      chains: [
        { boxId: boxOf(A, 2.5), deviceIds: ["device-3"] },
        { boxId: boxOf(A, 2.5), deviceIds: ["device-2", "device-5"] },
        { boxId: boxOf(B, 2.5), deviceIds: ["device-4"] },
      ],
      switches: [],
      directDeviceIds: [],
    });
  });

  it("reads a Circuit's wiring back: switches per box and direct devices", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = onFace(plan, "wall-face-4", 1500, "board"); // device-1
    plan = ceiling(plan, { x: 1500, y: 1500 }); // device-2
    plan = onFace(plan, "wall-face-2", 300, "switch"); // device-3
    plan = onFace(plan, "wall-face-1", 1000, "oven"); // device-4
    const circuitOf = (id: string) => plan.circuits.find((c) => c.deviceIds.includes(id))!.id;
    expect(circuitWiring(plan, circuitOf("device-2"))).toEqual({
      boxIds: [boxOf(A, 1.5)],
      chains: [{ boxId: boxOf(A, 1.5), deviceIds: ["device-2"] }],
      switches: [{ boxId: boxOf(A, 1.5), deviceId: "device-3" }],
      directDeviceIds: [],
    });
    expect(circuitWiring(plan, circuitOf("device-4"))).toEqual({
      boxIds: [],
      chains: [],
      switches: [],
      directDeviceIds: ["device-4"],
    });
    expect(circuitWiring(plan, "circuit-99")).toBeUndefined();
  });

  it("drops a Cable whose ends changed, with its Route", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 500, y: 1500 }); // device-1
    const hop = plan.cables[0]!;
    const route = {
      id: hop.id.replace(/^cable:/, "route:"),
      cableId: hop.id,
      segmentIds: [],
      waypointIds: [],
    };
    plan = ceiling({ ...plan, routes: [route] }, { x: 2000, y: 1500 }); // device-2, now first from the box
    expect(cablesOf(plan)).toEqual(
      sorted([`chain-hop ${boxOf(A, 1.5)} → device-2`, "chain-hop device-2 → device-1"]),
    );
    expect(plan.routes).toEqual([]);
  });

  it("returns the Plan's own parts when nothing the wiring reads changed", () => {
    let plan = door(base, "wall-face-2", 1500);
    plan = ceiling(plan, { x: 500, y: 1500 });
    const again = applyEdit(plan, { type: "setPreferences", preferences: {} });
    expect(again.boxes).toBe(plan.boxes);
    expect(again.cables).toBe(plan.cables);
    expect(again.circuits).toBe(plan.circuits);
  });
});
