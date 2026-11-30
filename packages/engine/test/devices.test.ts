import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  clampDevices,
  createMemoryFolder,
  createProject,
  derive,
  deviceFacing,
  EditError,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };

/**
 * A frozen plan with one Level (level-1, ceiling 2700; its Outdoor area is space-1) and two rooms:
 * "Kitchen" (space-2), a 4000 x 3000 rectangle of single faces (wall-face-1 is its top, y = 0, then
 * clockwise), and "Hall" (space-3), 3000 wide next to it (x 5000..8000; wall-face-5 is its top).
 */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  const rect = (x0: number, y0: number, x1: number, y1: number) => [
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
    faces: [...rect(0, 0, 4000, 3000), ...rect(5000, 0, 8000, 3000)],
  });
  plan = applyEdit(plan, {
    type: "addRoom",
    levelId: "level-1",
    point: { x: 2000, y: 1500 },
    name: "Kitchen",
  });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 6500, y: 1500 }, name: "Hall" });
  base = deepFreeze(plan);
});

const ceiling = (plan: Plan, position: Pt, deviceType = "light-ceiling") =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "ceiling", levelId: "level-1", position });
const onFace = (plan: Plan, wallFaceId: string, offsetMm: number, deviceType = "socket", heightMm?: number) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType,
    mount: "wall",
    wallFaceId,
    offsetMm,
    ...(heightMm === undefined ? {} : { heightMm }),
  });
/** The base plus a lone face outside both rooms (wall-face-9): an outer face. */
const withOuterFace = (plan: Plan) =>
  applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [{ a: { x: 0, y: -2000 }, b: { x: 3000, y: -2000 } }],
  });
const exteriorSocket = (plan: Plan, wallFaceId: string) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "socket",
    mount: "exterior-wall",
    wallFaceId,
    offsetMm: 1000,
  });
const warningIds = (plan: Plan) => derive(plan).warnings.map((w) => w.ruleId);

describe("adding a device", () => {
  it("puts a ceiling device at its plan position, in the room under it", () => {
    const plan = ceiling(base, { x: 2000, y: 1500 });
    expect(plan.devices).toEqual([
      {
        id: "device-1",
        type: "light-ceiling",
        spaceId: "space-2",
        mount: "ceiling",
        position: { x: 2000, y: 1500 },
      },
    ]);
  });

  it("puts a wall device on its face at the catalog's default height, in the room on the face's inner side", () => {
    const plan = onFace(base, "wall-face-1", 1200);
    expect(plan.devices).toEqual([
      {
        id: "device-1",
        type: "socket",
        spaceId: "space-2",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 1200,
        heightMm: 300,
      },
    ]);
  });

  it("takes a given height over the default", () => {
    expect(onFace(base, "wall-face-1", 1200, "switch", 1100).devices[0]).toMatchObject({ heightMm: 1100 });
    expect(onFace(base, "wall-face-1", 1200, "switch").devices[0]).toMatchObject({ heightMm: 1050 });
  });

  it("refuses a mount the type does not allow", () => {
    expect(() => onFace(base, "wall-face-1", 1000, "light-ceiling")).toThrow(EditError);
    expect(() => ceiling(base, { x: 2000, y: 1500 }, "socket")).toThrow(EditError);
  });

  it("refuses a wall device past the face, above the ceiling, or on a missing face or type", () => {
    expect(() => onFace(base, "wall-face-1", 4002)).toThrow(EditError);
    expect(() => onFace(base, "wall-face-1", -1)).toThrow(EditError);
    expect(() => onFace(base, "wall-face-1", 1000, "socket", 2800)).toThrow(EditError);
    expect(() => onFace(base, "wall-face-99", 1000)).toThrow(EditError);
    expect(() => onFace(base, "wall-face-1", 1000, "nothing")).toThrow(EditError);
    expect(() => onFace(base, "wall-face-1", 10.5)).toThrow(EditError);
  });
});

describe("a device's Space is derived inside every edit", () => {
  it("moves a ceiling device to the room it is dragged into", () => {
    const moved = applyEdit(ceiling(base, { x: 2000, y: 1500 }), {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { position: { x: 6500, y: 1500 } },
    });
    expect(moved.devices[0]).toMatchObject({ spaceId: "space-3", position: { x: 6500, y: 1500 } });
  });

  it("puts a device that leaves every room in the Level's Outdoor area", () => {
    const moved = applyEdit(ceiling(base, { x: 2000, y: 1500 }), {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { position: { x: 4500, y: 1500 } },
    });
    expect(moved.devices[0]).toMatchObject({ spaceId: "space-1" });
  });

  it("follows a face edit: a face drawn across the room puts the device in the other part", () => {
    const placed = ceiling(base, { x: 3000, y: 1500 });
    const opened = applyEdit(placed, { type: "deleteWallFaces", faceIds: ["wall-face-2"] });
    // The room's loop is open: it keeps its outline, and the device its room.
    expect(opened.devices[0]).toMatchObject({ spaceId: "space-2" });
    const closed = applyEdit(opened, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: { x: 2500, y: 0 }, b: { x: 2500, y: 3000 } }],
    });
    // The room closes again at x = 2500, and the device at x = 3000 is outside it.
    expect(closed.devices[0]).toMatchObject({ spaceId: "space-1" });
  });

  it("follows a new room: a device already standing where a room is made joins it", () => {
    const outer = applyEdit(base, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [
        { a: { x: 0, y: 4000 }, b: { x: 3000, y: 4000 } },
        { a: { x: 3000, y: 4000 }, b: { x: 3000, y: 6000 } },
        { a: { x: 3000, y: 6000 }, b: { x: 0, y: 6000 } },
        { a: { x: 0, y: 6000 }, b: { x: 0, y: 4000 } },
      ],
    });
    const placed = ceiling(outer, { x: 1500, y: 5000 });
    expect(placed.devices[0]).toMatchObject({ spaceId: "space-1" });
    const room = applyEdit(placed, {
      type: "addRoom",
      levelId: "level-1",
      point: { x: 1500, y: 5000 },
      name: "Study",
    });
    expect(room.devices[0]).toMatchObject({ spaceId: "space-4" });
  });
});

describe("a device's Space follows a dragged corner", () => {
  it("moves a ceiling device into the Outdoor area when a corner is dragged past it", () => {
    const placed = ceiling(base, { x: 3500, y: 1500 });
    expect(placed.devices[0]).toMatchObject({ spaceId: "space-2" });
    // Dragging the top right corner to x = 2000 makes the right Wall run from (2000, 0) to (4000, 3000):
    // at y = 1500 it is at x = 3000, so the device at x = 3500 is outside the Kitchen.
    const moved = applyEdit(placed, {
      type: "movePoint",
      levelId: "level-1",
      from: { x: 4000, y: 0 },
      to: { x: 2000, y: 0 },
    });
    expect(moved.devices[0]).toMatchObject({ spaceId: "space-1", position: { x: 3500, y: 1500 } });
    expect(warningIds(moved)).toContain("device-outside-room");
    // A corner that only reshapes the room around it leaves the device where it is.
    const kept = applyEdit(placed, {
      type: "movePoint",
      levelId: "level-1",
      from: { x: 4000, y: 0 },
      to: { x: 4000, y: -500 },
    });
    expect(kept.devices[0]).toMatchObject({ spaceId: "space-2" });
  });
});

describe("a wall device belongs to its face", () => {
  it("is deleted with its face", () => {
    const plan = applyEdit(onFace(base, "wall-face-1", 1000), {
      type: "deleteWallFaces",
      faceIds: ["wall-face-1"],
    });
    expect(plan.devices).toEqual([]);
  });

  it("is stored along its face, so it has no plan position of its own", () => {
    expect("position" in onFace(base, "wall-face-1", 1000).devices[0]!).toBe(false);
  });

  it("slides along its face and re-attaches to another face", () => {
    const slid = applyEdit(onFace(base, "wall-face-1", 1000), {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { offsetMm: 2500 },
    });
    expect(slid.devices[0]).toMatchObject({ offsetMm: 2500, wallFaceId: "wall-face-1" });
    const moved = applyEdit(slid, {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { wallFaceId: "wall-face-5", offsetMm: 500, heightMm: 1200 },
    });
    expect(moved.devices[0]).toMatchObject({
      wallFaceId: "wall-face-5",
      offsetMm: 500,
      heightMm: 1200,
      spaceId: "space-3",
    });
  });

  it("is pulled back onto its face when the face is shortened (clampDevices)", () => {
    const placed = onFace(base, "wall-face-1", 3800);
    const shorter = {
      ...placed,
      wallFaces: placed.wallFaces.map((f) => (f.id === "wall-face-1" ? { ...f, b: { x: 3000, y: 0 } } : f)),
    };
    expect(clampDevices(shorter, ["wall-face-1"]).devices[0]).toMatchObject({ offsetMm: 3000 });
    expect(clampDevices(placed, ["wall-face-1"])).toBe(placed);
  });

  it("is refused on an outer face while the mount is wall, and the other way round", () => {
    const outer = withOuterFace(base);
    expect(() => onFace(outer, "wall-face-9", 1000)).toThrow(EditError);
    const exterior = exteriorSocket(outer, "wall-face-9");
    expect(exterior.devices[0]).toMatchObject({ mount: "exterior-wall", spaceId: "space-1" });
    expect(() => exteriorSocket(outer, "wall-face-1")).toThrow(EditError);
  });
});

describe("a wall device on a thin Wall", () => {
  it("belongs to the room in front of its face, not the room on the far side of the Wall", () => {
    // A box of single faces; a 90 mm Wall (x = 3000 and 3090) stands on the bottom face and ends at
    // y = 1000, where a Room divider in line with its east face runs up to the top face.
    const empty = base.spaces.filter((s) => s.kind === "outdoor");
    let plan: Plan = { ...base, spaces: empty, wallFaces: [], walls: [] };
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [
        { a: { x: 0, y: 0 }, b: { x: 6000, y: 0 } },
        { a: { x: 6000, y: 0 }, b: { x: 6000, y: 4000 } },
        { a: { x: 6000, y: 4000 }, b: { x: 0, y: 4000 } },
        { a: { x: 0, y: 4000 }, b: { x: 0, y: 0 } },
        { a: { x: 3000, y: 1000 }, b: { x: 3000, y: 4000 } },
        { a: { x: 3090, y: 1000 }, b: { x: 3090, y: 4000 } },
      ],
    });
    plan = {
      ...plan,
      roomDividers: [
        {
          id: "room-divider-1",
          levelId: "level-1",
          polyline: [
            { x: 3090, y: 0 },
            { x: 3090, y: 1000 },
          ],
        },
      ],
    };
    plan = applyEdit(plan, {
      type: "addRoom",
      levelId: "level-1",
      point: { x: 1500, y: 2000 },
      name: "West",
    });
    plan = applyEdit(plan, {
      type: "addRoom",
      levelId: "level-1",
      point: { x: 4500, y: 2000 },
      name: "East",
    });
    const spaceOf = (name: string) => plan.spaces.find((s) => s.kind === "room" && s.name === name)!.id;
    const faceAt = (x: number) => plan.wallFaces.find((f) => f.a.x === x && f.b.x === x)!.id;

    // Both faces run south, so each face's left is the west: the band for the east face.
    const east = onFace(plan, faceAt(3090), 1500);
    expect(east.devices.at(-1)!.spaceId).toBe(spaceOf("East"));
    expect(deviceFacing(east, east.devices.at(-1)!)).toEqual({ x: 1, y: -0 });
    const west = onFace(plan, faceAt(3000), 1500);
    expect(west.devices.at(-1)!.spaceId).toBe(spaceOf("West"));
  });
});

describe("devices and Openings", () => {
  const withOpening = (plan: Plan, openingType: string) =>
    applyEdit(plan, { type: "addOpening", wallFaceId: "wall-face-1", openingType, offsetMm: 1000 });

  it("refuses a device placed inside an Opening, counting height (below a sill is fine)", () => {
    const door = withOpening(base, "door-90");
    expect(() => onFace(door, "wall-face-1", 1450)).toThrow(EditError);
    expect(() => onFace(door, "wall-face-1", 900)).not.toThrow();
    const window = withOpening(base, "window-120");
    expect(() => onFace(window, "wall-face-1", 1500, "socket", 300)).not.toThrow();
    expect(() => onFace(window, "wall-face-1", 1500, "socket", 1000)).toThrow(EditError);
  });

  it("raises 'device inside an Opening' when an Opening is placed over it, and clears when it is gone", () => {
    const placed = onFace(base, "wall-face-1", 1450, "socket", 1000);
    expect(warningIds(placed)).not.toContain("device-in-opening");
    const covered = withOpening(placed, "door-90");
    const warning = derive(covered).warnings.find((w) => w.ruleId === "device-in-opening");
    expect(warning).toMatchObject({ severity: "warning", objectIds: ["device-1", "opening-1"] });
    const cleared = applyEdit(covered, { type: "deleteOpenings", openingIds: ["opening-1"] });
    expect(warningIds(cleared)).not.toContain("device-in-opening");
  });
});

describe("Warning: device outside any room", () => {
  it("fires for a ceiling device outside every room and clears when it is moved back in", () => {
    const outside = ceiling(base, { x: 4500, y: 1500 });
    const warning = derive(outside).warnings.find((w) => w.ruleId === "device-outside-room");
    expect(warning).toMatchObject({ severity: "warning", objectIds: ["device-1"] });
    expect(warningIds(ceiling(base, { x: 2000, y: 1500 }))).not.toContain("device-outside-room");
    const back = applyEdit(outside, {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { position: { x: 2000, y: 1500 } },
    });
    expect(warningIds(back)).not.toContain("device-outside-room");
  });

  it("does not fire for an exterior-wall device, which belongs to the Outdoor area", () => {
    expect(warningIds(exteriorSocket(withOuterFace(base), "wall-face-9"))).not.toContain(
      "device-outside-room",
    );
  });
});

describe("deleting devices", () => {
  it("removes them, and refuses ones that do not exist", () => {
    const plan = applyEdit(ceiling(base, { x: 2000, y: 1500 }), {
      type: "deleteDevices",
      deviceIds: ["device-1"],
    });
    expect(plan.devices).toEqual([]);
    expect(() => applyEdit(plan, { type: "deleteDevices", deviceIds: ["device-1"] })).toThrow(EditError);
  });
});

describe("exactly one main board", () => {
  const board = (plan: Plan, wallFaceId = "wall-face-1", offsetMm = 1000) =>
    applyEdit(plan, { type: "addDevice", deviceType: "board", mount: "wall", wallFaceId, offsetMm });

  it("places the first board and refuses a second", () => {
    const placed = board(base);
    expect(placed.devices).toHaveLength(1);
    expect(warningIds(placed)).not.toContain("no-main-board");
    expect(() => board(placed, "wall-face-5", 1000)).toThrow(EditError);
    expect(warningIds(base)).toContain("no-main-board");
  });

  it("lets another board go in once the first is deleted", () => {
    const gone = applyEdit(board(base), { type: "deleteDevices", deviceIds: ["device-1"] });
    expect(() => board(gone, "wall-face-5", 1000)).not.toThrow();
  });
});

describe("overriding a catalog value", () => {
  const socket = () => ceiling(base, { x: 2000, y: 1500 }, "light-ceiling");
  const override = (plan: Plan, overrides: Record<string, unknown>, deviceId = "device-1") =>
    applyEdit(plan, {
      type: "updateDevice",
      deviceId,
      changes: { overrides },
    } as Parameters<typeof applyEdit>[1]);

  it("stores the value on the device, leaving the catalog alone", () => {
    const plan = override(socket(), { designLoadW: 100, ipRating: 44 });
    expect(plan.devices[0]).toMatchObject({ designLoadW: 100, ipRating: 44 });
    expect(plan.catalog.deviceTypes.find((t) => t.id === "light-ceiling")).toMatchObject({
      designLoadW: 60,
      ipRating: 20,
    });
  });

  it("clears an override with null, and when the value is the catalog's own", () => {
    const set = override(socket(), { designLoadW: 100, continuous: true });
    const cleared = override(set, { designLoadW: null, continuous: false });
    expect("designLoadW" in cleared.devices[0]!).toBe(false);
    expect("continuous" in cleared.devices[0]!).toBe(false);
    expect(override(socket(), { designLoadW: 60 }).devices[0]).toEqual(socket().devices[0]);
  });

  it("keeps the other overrides and the position when one changes", () => {
    const set = override(socket(), { designLoadW: 100 });
    const more = override(set, { ipRating: 44 });
    expect(more.devices[0]).toMatchObject({ designLoadW: 100, ipRating: 44, position: { x: 2000, y: 1500 } });
  });

  it("works on a wall device and together with a move", () => {
    const wall = onFace(base, "wall-face-1", 1200);
    const plan = applyEdit(wall, {
      type: "updateDevice",
      deviceId: "device-1",
      changes: { offsetMm: 900, overrides: { gangs: 2 } },
    } as Parameters<typeof applyEdit>[1]);
    expect(plan.devices[0]).toMatchObject({ offsetMm: 900, gangs: 2 });
  });

  it("refuses values the catalog fields cannot hold", () => {
    expect(() => override(socket(), { gangs: 5 })).toThrow(EditError);
    expect(() => override(socket(), { designLoadW: -1 })).toThrow(EditError);
    expect(() => override(socket(), { ipRating: 4.5 })).toThrow(EditError);
    expect(() => override(socket(), { ending: "cable" })).toThrow(EditError);
  });

  it("is one undo step for several devices as a batch", () => {
    let plan = socket();
    plan = ceiling(plan, { x: 1000, y: 1000 }, "light-ceiling");
    const batch = applyEdit(plan, {
      type: "batch",
      edits: ["device-1", "device-2"].map((deviceId) => ({
        type: "updateDevice" as const,
        deviceId,
        changes: { overrides: { designLoadW: 15 } },
      })),
    } as Parameters<typeof applyEdit>[1]);
    expect(batch.devices.map((d) => (d as { designLoadW?: number }).designLoadW)).toEqual([15, 15]);
  });
});

describe("an exterior-wall device faces away from the building", () => {
  /** The Kitchen inside paired 200 mm walls: inner faces wall-face-1..4 (top first, clockwise), outer ring wall-face-5..8. */
  let ring: Plan;
  let reversedRing: Plan;
  const rect = (x0: number, y0: number, x1: number, y1: number) => [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
    { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
    { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  const house = async (faces: { a: Pt; b: Pt }[]) => {
    let plan = (await createProject(createMemoryFolder(), { name: "House" })).plan;
    plan = applyEdit(plan, {
      type: "addLevel",
      level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
    });
    plan = applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces });
    return applyEdit(plan, {
      type: "addRoom",
      levelId: "level-1",
      point: { x: 2000, y: 1500 },
      name: "Kitchen",
    });
  };
  beforeAll(async () => {
    ring = await house([...rect(0, 0, 4000, 3000), ...rect(-200, -200, 4200, 3200)]);
    // The same house drawn the other way round.
    reversedRing = await house([
      ...rect(0, 0, 4000, 3000)
        .reverse()
        .map(({ a, b }) => ({ a: b, b: a })),
      ...rect(-200, -200, 4200, 3200)
        .reverse()
        .map(({ a, b }) => ({ a: b, b: a })),
    ]);
  });

  it("points out from every side of the house", () => {
    const sides = [
      ["wall-face-5", { x: 0, y: -1 }],
      ["wall-face-6", { x: 1, y: 0 }],
      ["wall-face-7", { x: 0, y: 1 }],
      ["wall-face-8", { x: -1, y: 0 }],
    ] as const;
    for (const [faceId, away] of sides) {
      const plan = exteriorSocket(ring, faceId);
      const facing = deviceFacing(plan, plan.devices[0]!)!;
      expect(facing.x).toBeCloseTo(away.x);
      expect(facing.y).toBeCloseTo(away.y);
      expect(plan.devices[0]!.spaceId).toBe("space-1");
    }
  });

  it("is not changed by which way the faces were drawn", () => {
    const outer = reversedRing.wallFaces.filter((f) => f.a.y === -200 && f.b.y === -200);
    expect(outer).toHaveLength(1);
    const plan = exteriorSocket(reversedRing, outer[0]!.id);
    const facing = deviceFacing(plan, plan.devices[0]!)!;
    expect(facing.x).toBeCloseTo(0);
    expect(facing.y).toBeCloseTo(-1);
  });
});
