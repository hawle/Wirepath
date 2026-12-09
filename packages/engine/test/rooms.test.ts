import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  derive,
  EditError,
  outerWallFaceIds,
  roomAt,
  roomLoopAt,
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
/** The four faces of a rectangle. */
const rect = (x0: number, y0: number, x1: number, y1: number): Seg[] => [
  h(y0, x0, x1),
  v(x1, y0, y1),
  h(y1, x1, x0),
  v(x0, y1, y0),
];

const add = (plan: Plan, ...faces: Seg[]): Plan =>
  applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: faces.map(([a, b]) => ({ a, b })) });
const addRoom = (plan: Plan, point: Pt, name = "Room"): Plan =>
  applyEdit(plan, { type: "addRoom", levelId: "level-1", point, name });
/** Room dividers put in directly, as fixtures (room-dividers.test.ts covers the divider edits). */
const withDividers = (plan: Plan, ...polylines: Pt[][]): Plan => ({
  ...plan,
  roomDividers: polylines.map((polyline, i) => ({
    id: `room-divider-${i + 1}`,
    levelId: "level-1",
    polyline,
  })),
});

const rooms = (plan: Plan) => plan.spaces.filter((s) => s.kind === "room");
const lastRoom = (plan: Plan) => rooms(plan).at(-1)!;
/** A ring as sorted "x,y" corners: what it encloses, whatever corner it starts at. */
const corners = (ring: readonly Pt[]) => ring.map((q) => `${q.x},${q.y}`).sort();
const outlineOf = (plan: Plan) => {
  const room = lastRoom(plan);
  return room.kind === "outdoor" ? [] : corners(room.polygon.outline);
};
const notEnclosed = (plan: Plan) =>
  derive(plan)
    .warnings.filter((w) => w.ruleId === "room-not-enclosed")
    .map((w) => w.objectIds);

describe("making a room: the smallest closed loop around a point", () => {
  it("makes a room of the loop of faces around the point, with the next Space ID", () => {
    const next = addRoom(add(base, ...rect(0, 0, 4000, 3000)), p(1000, 1000), "Kitchen");

    expect(lastRoom(next)).toMatchObject({
      id: "space-2",
      levelId: "level-1",
      kind: "room",
      roomType: "other",
      name: "Kitchen",
    });
    expect(outlineOf(next)).toEqual(corners([p(0, 0), p(4000, 0), p(4000, 3000), p(0, 3000)]));
    expect(lastRoom(next)).toMatchObject({ polygon: { holes: [] } });
  });

  it("splits faces at T-junctions: a partition ending mid-face closes two rooms", () => {
    // One long face along the top and bottom; the partition at x = 2500 ends on both.
    const traced = add(
      base,
      h(0, 0, 6000),
      h(3000, 0, 6000),
      v(0, 0, 3000),
      v(6000, 0, 3000),
      v(2500, 0, 3000),
    );

    expect(outlineOf(addRoom(traced, p(1000, 1500)))).toEqual(
      corners([p(0, 0), p(2500, 0), p(2500, 3000), p(0, 3000)]),
    );
    expect(outlineOf(addRoom(traced, p(4000, 1500)))).toEqual(
      corners([p(2500, 0), p(6000, 0), p(6000, 3000), p(2500, 3000)]),
    );
  });

  it("joins faces that end a few millimetres off the face they meet", () => {
    const traced = add(base, ...rect(0, 0, 6000, 3000), v(2500, 2, 2998));
    expect(outlineOf(addRoom(traced, p(1000, 1500)))).toEqual(
      corners([p(0, 0), p(2500, 0), p(2500, 3000), p(0, 3000)]),
    );
  });

  it("closes a wing's room on the part of a Wall's outer face it sits on (#249)", () => {
    // A 10 × 3 m block of 300 mm Walls and a 4 × 3 m wing on its top-left, whose side Walls end
    // on the block's top outer face: that face bounds the wing from x 300 to 3700 and faces the
    // outside further on.
    const block = [...rect(0, 3000, 10000, 6000), ...rect(300, 3300, 9700, 5700)];
    const wing = [
      h(0, 0, 4000),
      h(300, 300, 3700),
      v(0, 0, 3000),
      v(300, 300, 3000),
      v(4000, 0, 3000),
      v(3700, 300, 3000),
    ];
    const traced = add(base, ...block, ...wing);
    expect(outlineOf(addRoom(traced, p(2000, 1500)))).toEqual(
      corners([p(300, 300), p(3700, 300), p(3700, 3000), p(300, 3000)]),
    );
  });

  it("goes around a stub that ends inside the room", () => {
    const traced = add(base, ...rect(0, 0, 4000, 3000), v(2000, 0, 1000));
    expect(outlineOf(addRoom(traced, p(1000, 2000)))).toEqual(
      corners([p(0, 0), p(4000, 0), p(4000, 3000), p(0, 3000)]),
    );
  });

  it("cuts a closed loop inside the room out as a hole, and makes a room of the hole too", () => {
    const traced = add(base, ...rect(0, 0, 6000, 6000), ...rect(2000, 2000, 3000, 3000));

    const outer = addRoom(traced, p(500, 500));
    const room = lastRoom(outer);
    if (room.kind === "outdoor") throw new Error("expected a room");
    expect(room.polygon.holes.map(corners)).toEqual([
      corners([p(2000, 2000), p(3000, 2000), p(3000, 3000), p(2000, 3000)]),
    ]);

    const both = addRoom(outer, p(2500, 2500));
    expect(outlineOf(both)).toEqual(corners([p(2000, 2000), p(3000, 2000), p(3000, 3000), p(2000, 3000)]));
  });

  it("uses Room dividers as loop edges, straight or with corners", () => {
    const square = add(base, ...rect(0, 0, 4000, 4000));

    const straight = withDividers(square, [p(2000, 0), p(2000, 4000)]);
    expect(outlineOf(addRoom(straight, p(1000, 1000)))).toEqual(
      corners([p(0, 0), p(2000, 0), p(2000, 4000), p(0, 4000)]),
    );

    const bent = withDividers(square, [p(2000, 0), p(2000, 2000), p(4000, 2000)]);
    expect(outlineOf(addRoom(bent, p(3000, 1000)))).toEqual(
      corners([p(2000, 0), p(4000, 0), p(4000, 2000), p(2000, 2000)]),
    );
  });

  it("ignores the outer faces: a gap in the inner faces is not closed by the outer ones", () => {
    // An outer Wall 200 mm thick all round; the inner face along the bottom has a 600 mm gap.
    const outer = rect(-200, -200, 4200, 3200);
    const inner = [h(0, 0, 4000), v(4000, 0, 3000), h(3000, 4000, 2600), h(3000, 2000, 0), v(0, 3000, 0)];
    const traced = add(base, ...outer, ...inner);

    expect(() => addRoom(traced, p(1000, 1000))).toThrow(
      new EditError("Not enclosed: close the gap or draw a Room divider"),
    );
    expect(roomLoopAt(traced, "level-1", p(1000, 1000))).toMatchObject({ kind: "open" });

    const closed = add(traced, h(3000, 2600, 2000));
    expect(outlineOf(addRoom(closed, p(1000, 1000)))).toEqual(
      corners([p(0, 0), p(4000, 0), p(4000, 3000), p(0, 3000)]),
    );
  });

  it("refuses a point between the two faces of a Wall, and tells which Wall it is", () => {
    const traced = add(base, ...rect(-200, -200, 4200, 3200), ...rect(0, 0, 4000, 3000));
    const wall = traced.walls.find((w) => w.faceIds.length === 2 && w.faceIds.includes("wall-face-1"))!;

    expect(roomLoopAt(traced, "level-1", p(2000, -100))).toEqual({ kind: "wall", wallId: wall.id });
    expect(() => addRoom(traced, p(2000, -100))).toThrow(EditError);
  });

  it("refuses a point outside every loop, and names the free ends of the gap", () => {
    const open = add(base, h(0, 0, 4000), v(4000, 0, 3000), h(3000, 4000, 0));

    expect(() => addRoom(open, p(1000, 1000))).toThrow(EditError);
    const loop = roomLoopAt(open, "level-1", p(1000, 1000));
    expect(loop.kind === "open" && corners(loop.freeEnds)).toEqual(corners([p(0, 0), p(0, 3000)]));
  });

  it("never lets two rooms overlap: a second room in the same loop is refused", () => {
    const one = addRoom(add(base, ...rect(0, 0, 4000, 3000)), p(1000, 1000));
    expect(() => addRoom(one, p(3000, 2000))).toThrow(EditError);
    expect(roomAt(one, "level-1", p(3000, 2000))).toBe("space-2");
    expect(roomAt(one, "level-1", p(5000, 2000))).toBeNull();
  });

  it("never reaches into a Wall through its open end: the end of a Wall closes the room", () => {
    // A box of single faces; a 90 mm Wall (faces at x = 3000 and 3090) stands on the bottom face and
    // ends at y = 1000, where a Room divider in line with its east face runs up to the top face.
    const traced = withDividers(
      add(base, ...rect(0, 0, 6000, 4000), v(3000, 1000, 4000), v(3090, 1000, 4000)),
      [p(3090, 0), p(3090, 1000)],
    );
    expect(traced.walls.some((w) => w.faceIds.length === 2)).toBe(true);

    const west = addRoom(traced, p(1500, 2000), "West");
    expect(outlineOf(west)).toEqual(
      corners([p(0, 0), p(3090, 0), p(3090, 1000), p(3000, 1000), p(3000, 4000), p(0, 4000)]),
    );
    expect(roomAt(west, "level-1", p(3045, 2000))).toBeNull();
    expect(roomLoopAt(west, "level-1", p(3045, 2000))).toMatchObject({ kind: "wall" });
  });

  it("refuses a Level that does not exist", () => {
    expect(() =>
      applyEdit(base, { type: "addRoom", levelId: "level-9", point: p(0, 0), name: "Room" }),
    ).toThrow(new EditError("level level-9 does not exist"));
  });
});

describe("inner and outer Wall faces", () => {
  it("calls the faces of the outer Walls that face the outside outer, and every other face inner", () => {
    // Outer Wall 200 mm thick (faces 1-4 outside, 5-8 inside), a partition of two faces (9, 10).
    const traced = add(
      base,
      ...rect(-200, -200, 8200, 4200),
      ...rect(0, 0, 8000, 4000),
      v(4000, 0, 4000),
      v(4120, 0, 4000),
    );
    expect([...outerWallFaceIds(traced, "level-1")].sort()).toEqual([
      "wall-face-1",
      "wall-face-2",
      "wall-face-3",
      "wall-face-4",
    ]);
  });

  it("calls every face of a closed single-line drawing inner, and a lone open line outer", () => {
    const closed = add(base, ...rect(0, 0, 4000, 3000));
    expect(outerWallFaceIds(closed, "level-1").size).toBe(0);
    expect([...outerWallFaceIds(add(base, h(0, 0, 4000)), "level-1")]).toEqual(["wall-face-1"]);
  });
});

describe("re-tracing rooms inside every edit", () => {
  it("keeps the old outline and raises Room not enclosed when a face is deleted; adding it back clears it", () => {
    const room = addRoom(add(base, ...rect(0, 0, 4000, 3000)), p(1000, 1000), "Kitchen");
    expect(notEnclosed(room)).toEqual([]);

    const open = applyEdit(room, { type: "deleteWallFaces", faceIds: ["wall-face-2"] });
    expect(lastRoom(open)).toEqual(lastRoom(room));
    expect(notEnclosed(open)).toEqual([["space-2"]]);
    expect(derive(open).warnings.find((w) => w.ruleId === "room-not-enclosed")).toMatchObject({
      severity: "warning",
      params: { name: "Kitchen" },
      message: "Kitchen is not enclosed",
    });

    const closed = add(open, v(4000, 0, 3000));
    expect(notEnclosed(closed)).toEqual([]);
  });

  it("follows its loop: a closed loop added inside a room becomes a hole, and goes when it opens", () => {
    const room = addRoom(add(base, ...rect(0, 0, 6000, 6000)), p(500, 500));
    const column = add(room, ...rect(2000, 2000, 3000, 3000));
    const traced = lastRoom(column);
    expect(traced.kind !== "outdoor" && traced.polygon.holes.map(corners)).toEqual([
      corners([p(2000, 2000), p(3000, 2000), p(3000, 3000), p(2000, 3000)]),
    ]);

    const opened = applyEdit(column, { type: "deleteWallFaces", faceIds: ["wall-face-5"] });
    const after = lastRoom(opened);
    expect(after.kind !== "outdoor" && after.polygon.holes).toEqual([]);
    expect(notEnclosed(opened)).toEqual([]);
  });

  it("follows a divider: a room whose divider is gone keeps its outline while it shares a loop", () => {
    const square = withDividers(add(base, ...rect(0, 0, 4000, 4000)), [p(2000, 0), p(2000, 4000)]);
    const two = addRoom(addRoom(square, p(1000, 1000), "Left"), p(3000, 1000), "Right");
    expect(notEnclosed(two)).toEqual([]);

    // Without its divider the two rooms share one loop: until `mergeRooms` keeps one, neither
    // room may grow over the other.
    const merged = add({ ...two, roomDividers: [] }, h(4000, 4000, 5000));
    expect(rooms(merged).map((r) => r.kind !== "outdoor" && corners(r.polygon.outline))).toEqual(
      rooms(two).map((r) => r.kind !== "outdoor" && corners(r.polygon.outline)),
    );
    expect(notEnclosed(merged)).toEqual([["space-2"], ["space-3"]]);
  });

  it("never re-traces the Outdoor area", () => {
    const traced = add(base, ...rect(0, 0, 4000, 3000));
    expect(traced.spaces.find((s) => s.kind === "outdoor")).toEqual(base.spaces[0]);
  });
});

describe("room names: numbers are counters", () => {
  it("records the number of a suggested name so it is never issued again", () => {
    const room = addRoom(add(base, ...rect(0, 0, 4000, 3000)), p(1000, 1000), "Other");
    const named = applyEdit(room, {
      type: "setRoomTypeAndName",
      spaceId: "space-2",
      roomType: "bedroom",
      name: "Bedroom 2",
      nameNumber: 2,
    });
    expect(named.counters["room-name:bedroom"]).toBe(2);
    const lower = applyEdit(named, {
      type: "setRoomTypeAndName",
      spaceId: "space-2",
      roomType: "bedroom",
      name: "Bedroom 1",
      nameNumber: 1,
    });
    expect(lower.counters["room-name:bedroom"]).toBe(2);
  });
});

describe("a room's Wall-zone override", () => {
  const withRoom = () => addRoom(add(base, ...rect(0, 0, 4000, 3000)), p(1000, 1000), "Kitchen");

  it("is set and cleared with setRoomWallZoneMode", () => {
    const plan = withRoom();
    const id = lastRoom(plan).id;
    const set = applyEdit(plan, { type: "setRoomWallZoneMode", spaceId: id, mode: "vertical" });
    expect(set.spaces.find((s) => s.id === id)).toMatchObject({ wallZoneMode: "vertical" });
    const cleared = applyEdit(set, { type: "setRoomWallZoneMode", spaceId: id, mode: null });
    expect(cleared.spaces.find((s) => s.id === id)).not.toHaveProperty("wallZoneMode");
  });

  it("refuses the Outdoor area and unknown spaces", () => {
    const edit = (spaceId: string) =>
      applyEdit(base, { type: "setRoomWallZoneMode", spaceId, mode: "vertical" });
    expect(() => edit("space-1")).toThrow(EditError);
    expect(() => edit("space-99")).toThrow(EditError);
  });
});
