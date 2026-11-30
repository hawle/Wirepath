import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  derive,
  EditError,
  roomMerges,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };
type Seg = [Pt, Pt];

/** A frozen plan with one Level (level-1, its Outdoor Space is space-1). */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  base = deepFreeze(
    applyEdit(empty, {
      type: "addLevel",
      level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
    }),
  );
});

const p = (x: number, y: number): Pt => ({ x, y });
const h = (y: number, x0: number, x1: number): Seg => [p(x0, y), p(x1, y)];
const v = (x: number, y0: number, y1: number): Seg => [p(x, y0), p(x, y1)];
const rect = (x0: number, y0: number, x1: number, y1: number): Seg[] => [
  h(y0, x0, x1),
  v(x1, y0, y1),
  h(y1, x1, x0),
  v(x0, y1, y0),
];

const add = (plan: Plan, ...faces: Seg[]): Plan =>
  applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: faces.map(([a, b]) => ({ a, b })) });
const addRoom = (
  plan: Plan,
  point: Pt,
  name: string,
  roomType: Plan["spaces"][number]["roomType"] = "other",
) => applyEdit(plan, { type: "addRoom", levelId: "level-1", point, name, roomType });
const addDivider = (plan: Plan, ...polyline: Pt[]): Plan =>
  applyEdit(plan, { type: "addRoomDivider", levelId: "level-1", polyline });

const rooms = (plan: Plan) => plan.spaces.filter((s) => s.kind === "room");
const room = (plan: Plan, id: string) => {
  const found = plan.spaces.find((s) => s.id === id);
  if (found === undefined || found.kind === "outdoor") throw new Error(`no room ${id}`);
  return found;
};
/** A ring as sorted "x,y" corners: what it encloses, whatever corner it starts at. */
const corners = (ring: readonly Pt[]) => ring.map((q) => `${q.x},${q.y}`).sort();
const box = (x0: number, y0: number, x1: number, y1: number) =>
  corners([p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)]);
const notEnclosed = (plan: Plan) =>
  derive(plan)
    .warnings.filter((w) => w.ruleId === "room-not-enclosed")
    .map((w) => w.objectIds[0]);

/** A 6 x 4 m open-plan kitchen (space-2). */
const openPlan = () => addRoom(add(base, ...rect(0, 0, 6000, 4000)), p(1000, 1000), "Kitchen", "kitchen");

describe("a Room divider splits a room", () => {
  it("keeps the id, type and name on the larger part; the other part is a new room of the same type", () => {
    // The room's middle (3000, 2000) falls in the smaller part: 3500 x 2500 at the top right.
    const split = addDivider(openPlan(), p(2500, 0), p(2500, 2500), p(6000, 2500));

    expect(room(split, "space-2")).toMatchObject({ roomType: "kitchen", name: "Kitchen" });
    expect(corners(room(split, "space-2").polygon.outline)).toEqual(
      corners([p(0, 0), p(2500, 0), p(2500, 2500), p(6000, 2500), p(6000, 4000), p(0, 4000)]),
    );
    expect(room(split, "space-3")).toMatchObject({
      levelId: "level-1",
      roomType: "kitchen",
      name: "Kitchen 2",
    });
    expect(corners(room(split, "space-3").polygon.outline)).toEqual(box(2500, 0, 6000, 2500));
    expect(split.counters["room-name:kitchen"]).toBe(2);
    expect(notEnclosed(split)).toEqual([]);
  });

  it("moves the devices inside the part split off to the new room", () => {
    const ceiling = (x: number, y: number) =>
      ({
        type: "addDevice",
        deviceType: "light-ceiling",
        mount: "ceiling",
        levelId: "level-1",
        position: p(x, y),
      }) as const;
    // On the right face (wall-face-2, 0..4000 down x = 6000): one in each part.
    const wall = (offsetMm: number) =>
      ({
        type: "addDevice",
        deviceType: "socket",
        mount: "wall",
        wallFaceId: "wall-face-2",
        offsetMm,
      }) as const;
    const withDevices = applyEdit(openPlan(), {
      type: "batch",
      edits: [ceiling(1000, 1000), ceiling(5000, 1000), wall(1000), wall(3500)],
    });
    expect(withDevices.devices.map((d) => d.spaceId)).toEqual(["space-2", "space-2", "space-2", "space-2"]);

    const split = addDivider(withDevices, p(2500, 0), p(2500, 2500), p(6000, 2500));

    expect(split.devices.map((d) => [d.id, d.spaceId])).toEqual([
      ["device-1", "space-2"],
      ["device-2", "space-3"],
      ["device-3", "space-3"],
      ["device-4", "space-2"],
    ]);
  });

  describe("with a keepPoint", () => {
    // The smaller part is 3500 x 2500 at the top right (space-3 by default).
    const across = [p(2500, 0), p(2500, 2500), p(6000, 2500)];
    const keeping = (plan: Plan, keepPoint: Pt) =>
      applyEdit(plan, { type: "addRoomDivider", levelId: "level-1", polyline: across, keepPoint });

    it("keeps the id, type and name on the part holding the point, the larger part becoming the new room", () => {
      const split = keeping(openPlan(), p(4000, 1000));

      expect(room(split, "space-2")).toMatchObject({ roomType: "kitchen", name: "Kitchen" });
      expect(corners(room(split, "space-2").polygon.outline)).toEqual(box(2500, 0, 6000, 2500));
      expect(room(split, "space-3")).toMatchObject({ roomType: "kitchen", name: "Kitchen 2" });
      expect(corners(room(split, "space-3").polygon.outline)).toEqual(
        corners([p(0, 0), p(2500, 0), p(2500, 2500), p(6000, 2500), p(6000, 4000), p(0, 4000)]),
      );
      expect(split.counters["room-name:kitchen"]).toBe(2);
      expect(notEnclosed(split)).toEqual([]);
    });

    it("sends the devices to the Space whose part they lie in", () => {
      const withDevices = applyEdit(openPlan(), {
        type: "batch",
        edits: [
          {
            type: "addDevice",
            deviceType: "light-ceiling",
            mount: "ceiling",
            levelId: "level-1",
            position: p(1000, 3000),
          },
          {
            type: "addDevice",
            deviceType: "light-ceiling",
            mount: "ceiling",
            levelId: "level-1",
            position: p(5000, 1000),
          },
        ],
      });
      const split = keeping(withDevices, p(4000, 1000));
      expect(split.devices.map((d) => [d.id, d.spaceId])).toEqual([
        ["device-1", "space-3"],
        ["device-2", "space-2"],
      ]);
    });

    it("changes nothing when the point is in the larger part, or in no part", () => {
      const plain = addDivider(openPlan(), ...across);
      expect(keeping(openPlan(), p(1000, 3000))).toEqual(plain);
      expect(keeping(openPlan(), p(9000, 9000))).toEqual(plain);
    });
  });

  it("splits into as many rooms as there are parts, numbering each", () => {
    // A divider zig-zagging across the room twice cuts it in three.
    const split = addDivider(openPlan(), p(2000, 0), p(2000, 2000), p(4000, 2000), p(4000, 0));
    expect(rooms(split).map((r) => [r.id, r.name])).toEqual([
      ["space-2", "Kitchen"],
      ["space-3", "Kitchen 2"],
    ]);
    const twice = addDivider(split, p(0, 3000), p(6000, 3000));
    expect(rooms(twice).map((r) => [r.id, r.name])).toEqual([
      ["space-2", "Kitchen"],
      ["space-3", "Kitchen 2"],
      ["space-4", "Kitchen 3"],
    ]);
  });

  it("keeps the larger part when Wall faces cut a room, leaving the rest empty for a room of its own", () => {
    // A partition of two faces at x = 3500..3620; the room's middle (3000, 2000) is in the larger part.
    const cut = add(openPlan(), v(3500, 0, 4000), v(3620, 0, 4000));
    expect(rooms(cut).map((r) => r.id)).toEqual(["space-2"]);
    expect(corners(room(cut, "space-2").polygon.outline)).toEqual(box(0, 0, 3500, 4000));
    expect(notEnclosed(cut)).toEqual([]);

    // Its middle inside the new Wall band: the room still takes a part, not "not enclosed".
    const band = add(openPlan(), v(2940, 0, 4000), v(3060, 0, 4000));
    expect(rooms(band)).toHaveLength(1);
    expect(notEnclosed(band)).toEqual([]);

    // The empty part can be made a room, as the Rectangle room tool does.
    expect(rooms(addRoom(cut, p(5000, 2000), "Pantry"))).toHaveLength(2);
  });

  it("leaves a closed loop drawn loose inside a room as a hole, not a new room", () => {
    const column = add(openPlan(), ...rect(2000, 1000, 2500, 1500));
    expect(rooms(column).map((r) => r.id)).toEqual(["space-2"]);
    expect(room(column, "space-2").polygon.holes.map(corners)).toEqual([box(2000, 1000, 2500, 1500)]);
  });

  it("does not split a room off a loop that lies outside it", () => {
    // Two rooms side by side; a void (no room) beside them. Moving nothing, just adding a line
    // across the void, makes two empty loops there and changes no room.
    const traced = add(base, ...rect(0, 0, 6000, 4000), v(2000, 0, 4000), v(4000, 0, 4000));
    const two = addRoom(addRoom(traced, p(1000, 1000), "Left"), p(3000, 1000), "Middle");
    const after = add(two, h(2000, 4000, 6000));
    expect(rooms(after).map((r) => r.id)).toEqual(["space-2", "space-3"]);
    expect(after.spaces).toEqual(two.spaces);
  });
});

describe("Room divider edits", () => {
  it("refuses a divider whose ends are not on a Wall face or another divider", () => {
    const plan = openPlan();
    expect(() => addDivider(plan, p(2000, 100), p(2000, 4000))).toThrow(
      new EditError("A Room divider ends on a Wall face or another divider"),
    );
    expect(() => addDivider(plan, p(2000, 0), p(2000, 3000))).toThrow(EditError);
    expect(() => addDivider(plan, p(2000, 0))).toThrow(new EditError("a Room divider needs two ends"));
    expect(() => addDivider(plan, p(2000, 0), p(2000.5, 4000))).toThrow(EditError);
    expect(() => applyEdit(plan, { type: "addRoomDivider", levelId: "level-9", polyline: [] })).toThrow(
      new EditError("level level-9 does not exist"),
    );
  });

  it("lets a divider end on another divider", () => {
    const one = addDivider(openPlan(), p(3000, 0), p(3000, 4000));
    const two = addDivider(one, p(0, 2000), p(3000, 2000));
    expect(two.roomDividers.map((d) => d.id)).toEqual(["room-divider-1", "room-divider-2"]);
    expect(rooms(two)).toHaveLength(3);
  });

  it("moves a divider's corners with updateRoomDivider, and the rooms follow", () => {
    const split = addDivider(openPlan(), p(4000, 0), p(4000, 4000));
    const moved = applyEdit(split, {
      type: "updateRoomDivider",
      dividerId: "room-divider-1",
      polyline: [p(3500, 0), p(3500, 4000)],
    });
    expect(corners(room(moved, "space-2").polygon.outline)).toEqual(box(0, 0, 3500, 4000));
    expect(corners(room(moved, "space-3").polygon.outline)).toEqual(box(3500, 0, 6000, 4000));
    expect(() =>
      applyEdit(split, { type: "updateRoomDivider", dividerId: "room-divider-9", polyline: [] }),
    ).toThrow(new EditError("Room divider room-divider-9 does not exist"));
  });
});

describe("dragging a divider's corners (movePoint)", () => {
  const split = () => addDivider(openPlan(), p(2500, 0), p(2500, 2500), p(6000, 2500));
  const move = (plan: Plan, from: Pt, to: Pt) =>
    applyEdit(plan, { type: "movePoint", levelId: "level-1", from, to });

  it("moves a corner, and the rooms on both sides follow", () => {
    const moved = move(split(), p(2500, 2500), p(3000, 3000));
    expect(moved.roomDividers[0]!.polyline).toEqual([p(2500, 0), p(3000, 3000), p(6000, 2500)]);
    expect(corners(room(moved, "space-3").polygon.outline)).toEqual(
      corners([p(2500, 0), p(6000, 0), p(6000, 2500), p(3000, 3000)]),
    );
  });

  it("slides an end along its face, but refuses to take it off every face and divider", () => {
    expect(move(split(), p(2500, 0), p(2000, 0)).roomDividers[0]!.polyline[0]).toEqual(p(2000, 0));
    expect(() => move(split(), p(2500, 0), p(2500, 1000))).toThrow(
      new EditError("A Room divider ends on a Wall face or another divider"),
    );
  });
});

describe("merging rooms when the line between them goes", () => {
  const split = () => addDivider(openPlan(), p(4000, 0), p(4000, 4000));

  it("reports the rooms that would merge, larger first, and keeps both outlines until told", () => {
    const deleted = applyEdit(split(), { type: "deleteRoomDividers", dividerIds: ["room-divider-1"] });

    expect(deleted.roomDividers).toEqual([]);
    expect(roomMerges(deleted)).toEqual([{ levelId: "level-1", spaceIds: ["space-2", "space-3"] }]);
    expect(rooms(deleted)).toEqual(rooms(split()));
    expect(notEnclosed(deleted)).toEqual(["space-2", "space-3"]);
  });

  it("reports only the merges new since a Plan", () => {
    const before = split();
    const deleted = applyEdit(before, { type: "deleteRoomDividers", dividerIds: ["room-divider-1"] });
    expect(roomMerges(deleted, before)).toHaveLength(1);
    expect(roomMerges(deleted, deleted)).toEqual([]);
    expect(roomMerges(before)).toEqual([]);
  });

  it("merges into the room kept: the others go, their devices move to it, it takes the whole loop", () => {
    const before = split();
    const withDevice = applyEdit(before, {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position: p(5000, 1000),
    });
    expect(withDevice.devices[0]!.spaceId).toBe("space-3");
    const deleted = applyEdit(withDevice, { type: "deleteRoomDividers", dividerIds: ["room-divider-1"] });

    const merged = applyEdit(deleted, {
      type: "mergeRooms",
      keepId: "space-3",
      spaceIds: ["space-2", "space-3"],
    });

    expect(rooms(merged).map((r) => [r.id, r.name])).toEqual([["space-3", "Kitchen 2"]]);
    expect(corners(room(merged, "space-3").polygon.outline)).toEqual(box(0, 0, 6000, 4000));
    expect(merged.devices.map((d) => d.spaceId)).toEqual(["space-3"]);
    expect(notEnclosed(merged)).toEqual([]);
    expect(roomMerges(merged)).toEqual([]);
  });

  it("refuses to merge rooms that do not share a loop, or keep one not merged", () => {
    const plan = split();
    expect(() =>
      applyEdit(plan, { type: "mergeRooms", keepId: "space-2", spaceIds: ["space-2", "space-3"] }),
    ).toThrow(new EditError("space-2 and space-3 do not share one loop"));
    const deleted = applyEdit(plan, { type: "deleteRoomDividers", dividerIds: ["room-divider-1"] });
    expect(() =>
      applyEdit(deleted, { type: "mergeRooms", keepId: "space-1", spaceIds: ["space-2", "space-3"] }),
    ).toThrow(EditError);
  });

  it("asks nothing when a deleted divider closed no rooms apart", () => {
    const empty = addDivider(add(base, ...rect(0, 0, 6000, 4000)), p(4000, 0), p(4000, 4000));
    const deleted = applyEdit(empty, { type: "deleteRoomDividers", dividerIds: ["room-divider-1"] });
    expect(roomMerges(deleted)).toEqual([]);
    expect(() => applyEdit(empty, { type: "deleteRoomDividers", dividerIds: ["room-divider-7"] })).toThrow(
      new EditError("Room divider room-divider-7 does not exist"),
    );
  });
});
