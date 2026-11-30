import { beforeAll, describe, expect, it } from "vitest";
import { applyEdit, createMemoryFolder, createProject, derive, EditError, type Plan } from "../src/index.ts";
import { deepFreeze, region } from "./helpers.ts";

type Pt = { x: number; y: number };
type Seg = [Pt, Pt];

/** A frozen plan with one Level (level-1) and the project default Wall thickness of 100 mm. */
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

const add = (plan: Plan, ...faces: Seg[]): Plan =>
  deepFreeze(
    applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: faces.map(([a, b]) => ({ a, b })) }),
  );

const move = (plan: Plan, from: Pt, to: Pt): Plan =>
  applyEdit(plan, { type: "movePoint", levelId: "level-1", from, to });

/** The Walls as `faces thickness spans`, sorted, for compact assertions. */
const walls = (plan: Plan): string[] =>
  plan.walls
    .map(
      (w) =>
        `${w.faceIds.join("+")} ${w.thicknessMm} ${w.spans.map((s) => `${s.fromMm}-${s.toMm}`).join(" ")}`,
    )
    .sort();

const face = (plan: Plan, id: string) => plan.wallFaces.find((f) => f.id === id)!;

describe("moving a point", () => {
  it("moves every face end at the point and pairs the Walls again", () => {
    // wall-face-1 and -2 are a 200 mm Wall; wall-face-3 is joined to wall-face-1's end.
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(0, 200), p(3800, 200)], [p(4000, 0), p(4000, 3000)]);

    const next = move(plan, p(4000, 0), p(5000, 0));

    expect(face(next, "wall-face-1")).toEqual({
      id: "wall-face-1",
      levelId: "level-1",
      a: p(0, 0),
      b: p(5000, 0),
    });
    expect(face(next, "wall-face-3")).toEqual({
      id: "wall-face-3",
      levelId: "level-1",
      a: p(5000, 0),
      b: p(4000, 3000),
    });
    expect(face(next, "wall-face-2")).toBe(face(plan, "wall-face-2"));
    expect(walls(next)).toEqual([
      "wall-face-1 100 3800-5000",
      "wall-face-1+wall-face-2 200 0-3800 0-3800",
      "wall-face-3 100 0-3162",
    ]);
  });

  it("moves the Room divider corners and room corners at the point too, and nothing else", () => {
    const traced = add(base, [p(0, 0), p(4000, 0)], [p(4000, 0), p(4000, 4000)]);
    const plan = deepFreeze({
      ...traced,
      roomDividers: [{ id: "room-divider-1", levelId: "level-1", polyline: [p(4000, 0), p(2000, 2000)] }],
      spaces: [
        ...traced.spaces,
        {
          id: "space-9",
          levelId: "level-1",
          kind: "room" as const,
          roomType: "bedroom" as const,
          name: "Bedroom",
          polygon: region(0, 0, 4000),
        },
      ],
    });

    const next = move(plan, p(4000, 0), p(4500, -100));

    expect(next.roomDividers[0]!.polyline).toEqual([p(4500, -100), p(2000, 2000)]);
    const room = next.spaces.find((s) => s.id === "space-9")!;
    expect(room.kind === "room" && room.polygon.outline).toEqual([
      p(0, 0),
      p(4500, -100),
      p(4000, 4000),
      p(0, 4000),
    ]);
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor");
    expect(next.spaces.find((s) => s.kind === "outdoor")).toBe(outdoor);
  });

  it("leaves other Levels alone", () => {
    const twoLevels = deepFreeze(
      applyEdit(add(base, [p(0, 0), p(4000, 0)]), {
        type: "addLevel",
        level: { name: "First floor", elevationMm: 2700, ceilingHeightMm: 2500 },
      }),
    );
    const plan = deepFreeze(
      applyEdit(twoLevels, {
        type: "addWallFaces",
        levelId: "level-2",
        faces: [{ a: p(0, 0), b: p(0, 3000) }],
      }),
    );

    const next = move(plan, p(0, 0), p(-500, 0));

    expect(face(next, "wall-face-1").a).toEqual(p(-500, 0));
    expect(face(next, "wall-face-2")).toBe(face(plan, "wall-face-2"));
  });

  it("refuses a point with nothing at it, a target off the mm grid and a face shrunk to nothing", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(4000, 0), p(4000, 3000)]);

    expect(() => move(plan, p(10, 10), p(20, 20))).toThrow(EditError);
    expect(() => move(plan, p(4000, 0), p(4000.5, 0))).toThrow(EditError);
    expect(() => move(plan, p(4000, 0), p(0, 0))).toThrow("two different ends");
    expect(() =>
      applyEdit(plan, { type: "movePoint", levelId: "level-9", from: p(0, 0), to: p(1, 1) }),
    ).toThrow(EditError);
  });

  it("returns the same Plan when the point stays where it is", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)]);
    expect(move(plan, p(4000, 0), p(4000, 0))).toBe(plan);
  });

  it("carries the T-junction ends on a moved face along, at the same distance from its end that stays", () => {
    // wall-face-2 ends on wall-face-1, 2000 mm from its fixed end at (0, 0); a divider ends there too.
    const traced = add(base, [p(0, 0), p(4000, 0)], [p(2000, 0), p(2000, 3000)]);
    const plan = deepFreeze({
      ...traced,
      roomDividers: [{ id: "room-divider-1", levelId: "level-1", polyline: [p(2000, 0), p(1000, 1000)] }],
    });

    const tilted = move(plan, p(4000, 0), p(4000, 1000));
    // 2000 mm along the new direction (4000, 1000) / 4123.1.
    expect(face(tilted, "wall-face-2").a).toEqual(p(1940, 485));
    expect(tilted.roomDividers[0]!.polyline[0]).toEqual(p(1940, 485));

    const slid = move(plan, p(4000, 0), p(5000, 0));
    expect(face(slid, "wall-face-2")).toBe(face(plan, "wall-face-2"));
  });

  it("keeps the Openings and wall devices of a face where they were along it, inside the face", () => {
    const traced = add(base, [p(0, 0), p(4000, 0)]);
    const outdoor = traced.spaces[0]!.id;
    const plan = deepFreeze({
      ...traced,
      openings: [
        {
          id: "opening-1",
          wallFaceId: "wall-face-1",
          type: "passage",
          kind: "door" as const,
          offsetMm: 1000,
          widthMm: 900,
          heightMm: 2100,
          sillMm: 0,
          hinge: "none" as const,
        },
      ],
      devices: [
        {
          id: "device-1",
          type: "socket",
          spaceId: outdoor,
          mount: "exterior-wall" as const,
          wallFaceId: "wall-face-1",
          offsetMm: 3500,
          heightMm: 300,
        },
      ],
    });

    // The face grows at a: what is on it keeps its distance from b.
    const longer = move(plan, p(0, 0), p(-1000, 0));
    expect(longer.openings[0]!.offsetMm).toBe(2000);
    expect(longer.devices[0]!.mount !== "ceiling" && longer.devices[0]!.offsetMm).toBe(4500);

    // The face shrinks at b: what is on it stays, held inside the face.
    const shorter = move(plan, p(4000, 0), p(3000, 0));
    expect(shorter.openings[0]).toBe(plan.openings[0]);
    expect(shorter.devices[0]!.mount !== "ceiling" && shorter.devices[0]!.offsetMm).toBe(3000);
    const shortest = move(plan, p(4000, 0), p(1500, 0));
    expect(shortest.openings[0]!.offsetMm).toBe(600);
  });
});

describe("moving a point with rooms", () => {
  const rect = (x0: number, y0: number, x1: number, y1: number): Seg[] => [
    [p(x0, y0), p(x1, y0)],
    [p(x1, y0), p(x1, y1)],
    [p(x1, y1), p(x0, y1)],
    [p(x0, y1), p(x0, y0)],
  ];
  const addRoom = (plan: Plan, point: Pt, name: string): Plan =>
    deepFreeze(applyEdit(plan, { type: "addRoom", levelId: "level-1", point, name }));
  const outline = (plan: Plan, id: string) => {
    const room = plan.spaces.find((s) => s.id === id)!;
    return room.kind === "outdoor" ? [] : room.polygon.outline.map((q) => `${q.x},${q.y}`).sort();
  };
  const notEnclosed = (plan: Plan) =>
    derive(plan)
      .warnings.filter((w) => w.ruleId === "room-not-enclosed")
      .flatMap((w) => w.objectIds)
      .sort();

  it("keeps the room's outline on its faces when a corner moves", () => {
    const plan = addRoom(add(base, ...rect(0, 0, 4000, 3000)), p(1000, 1000), "Kitchen");

    const next = move(plan, p(4000, 0), p(5000, -500));

    expect(outline(next, "space-2")).toEqual(["0,0", "0,3000", "4000,3000", "5000,-500"]);
    expect(notEnclosed(next)).toEqual([]);
  });

  it("re-traces the room when a dragged face end closes a smaller loop inside it", () => {
    // wall-face-5 hangs from the bottom face into the room; its free end goes up onto the top face.
    const traced = add(base, ...rect(0, 0, 4000, 3000), [p(2000, 3000), p(2000, 1000)]);
    const plan = addRoom(traced, p(500, 500), "Living");
    expect(outline(plan, "space-2")).toHaveLength(4);

    const next = move(plan, p(2000, 1000), p(2000, 0));

    const half = outline(next, "space-2");
    expect(half).toHaveLength(4);
    expect(half).toEqual(expect.arrayContaining(["2000,0", "2000,3000"]));
  });

  it("leaves the re-trace out of a drag preview, moving only the room corners at the point", () => {
    const traced = add(base, ...rect(0, 0, 4000, 3000), [p(2000, 3000), p(2000, 1000)]);
    const plan = addRoom(traced, p(500, 500), "Living");

    const preview = applyEdit(plan, {
      type: "movePoint",
      levelId: "level-1",
      from: p(2000, 1000),
      to: p(2000, 0),
      preview: true,
    });

    expect(outline(preview, "space-2")).toEqual(outline(plan, "space-2"));
    expect(preview.wallFaces).toEqual(move(plan, p(2000, 1000), p(2000, 0)).wallFaces);
  });

  it("raises Room not enclosed when a face end is pulled off the face it ended on", () => {
    // wall-face-5 splits the rectangle in two: its ends sit on the top and bottom faces.
    const traced = add(base, ...rect(0, 0, 4000, 3000), [p(2000, 0), p(2000, 3000)]);
    const plan = addRoom(addRoom(traced, p(1000, 1000), "West"), p(3000, 1000), "East");
    expect(notEnclosed(plan)).toEqual([]);

    const next = move(plan, p(2000, 3000), p(2000, 2500));

    expect(notEnclosed(next)).toEqual(["space-2", "space-3"]);
    // Neither loop closes on its own any more: no re-traced outline, only the moved corner.
    expect(outline(next, "space-2")).toEqual(["0,0", "0,3000", "2000,0", "2000,2500"]);
  });

  it("leaves a T-junction end past a shortened face's new end where it is, so its room is not enclosed", () => {
    // West is closed by the top face, the left face, a bottom face and wall-face-4, which ends on the
    // top face at x = 3000; shortening the top face to 2000 leaves that end past its new end.
    const traced = add(
      base,
      [p(0, 0), p(4000, 0)],
      [p(0, 0), p(0, 3000)],
      [p(0, 3000), p(3000, 3000)],
      [p(3000, 0), p(3000, 3000)],
    );
    const plan = addRoom(traced, p(1000, 1000), "West");
    expect(notEnclosed(plan)).toEqual([]);

    const next = move(plan, p(4000, 0), p(2000, 0));

    expect(face(next, "wall-face-4").a).toEqual(p(3000, 0));
    expect(notEnclosed(next)).toEqual(["space-2"]);
  });

  it("never puts two T-junction ends past the new end on one point", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(1000, 0), p(1000, 3000)], [p(3000, 0), p(3000, 3000)]);

    const next = move(plan, p(4000, 0), p(500, 0));

    expect(face(next, "wall-face-2").a).toEqual(p(1000, 0));
    expect(face(next, "wall-face-3").a).toEqual(p(3000, 0));
  });

  it("still carries the T-junction ends within the new length, also when the face turns", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(1000, 0), p(1000, 3000)], [p(3000, 0), p(3000, 3000)]);

    const next = move(plan, p(4000, 0), p(2000, 1000));

    // 1000 mm from the fixed end along (2000, 1000) / 2236.07; the end at 3000 mm is past the new end.
    expect(face(next, "wall-face-2").a).toEqual(p(894, 447));
    expect(face(next, "wall-face-3").a).toEqual(p(3000, 0));
  });
});
