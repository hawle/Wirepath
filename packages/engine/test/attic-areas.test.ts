import { describe, expect, it } from "vitest";
import { applyEdit, createMemoryFolder, createProjectFromSample, derive, type Plan } from "../src/index.ts";
import { deepFreeze, square } from "./helpers.ts";

const sample = async (): Promise<Plan> => (await createProjectFromSample(createMemoryFolder())).plan;

type Pt = { x: number; y: number };
const rect = (x: number, y: number, w: number, h: number): Pt[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const bowtie: Pt[] = [
  { x: 0, y: 0 },
  { x: 2000, y: 2000 },
  { x: 2000, y: 0 },
  { x: 0, y: 2000 },
];

/** The sample's one Level with its attic areas, faces, rooms and Walls removed, so each test starts from a known state. */
async function bare(): Promise<{ plan: Plan; levelId: string }> {
  const plan = await sample();
  const levelId = plan.levels[0]!.id;
  const emptied: Plan = {
    ...plan,
    atticAreas: [],
    dismissedCrossings: [],
    wallFaces: [],
    walls: [],
    openings: [],
    devices: [],
    spaces: plan.spaces.filter((s) => s.kind === "outdoor"),
    levels: plan.levels.map(({ roof: _roof, ...level }) => level),
  };
  return { plan: deepFreeze(emptied), levelId };
}

describe("addAtticArea", () => {
  it("adds an area with the next never-reused ID", async () => {
    const { plan, levelId } = await bare();
    const polygon = square(0, 0, 1000);
    const one = applyEdit(plan, { type: "addAtticArea", levelId, kind: "trunk", polygon });
    const id = one.atticAreas[0]!.id;
    expect(one.atticAreas).toEqual([{ id, levelId, kind: "trunk", polygon }]);
    const gone = applyEdit(one, { type: "deleteAtticArea", areaId: id });
    const again = applyEdit(gone, { type: "addAtticArea", levelId, kind: "avoid", polygon });
    expect(again.atticAreas.map((a) => a.id)).not.toContain(id);
  });

  it("refuses an unknown Level and a Level that is not the top one", async () => {
    const { plan, levelId } = await bare();
    const polygon = square(0, 0, 1000);
    expect(() =>
      applyEdit(plan, { type: "addAtticArea", levelId: "level-99", kind: "trunk", polygon }),
    ).toThrow(/does not exist/);
    const upper = applyEdit(plan, {
      type: "addLevel",
      level: { name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 },
    });
    expect(() => applyEdit(upper, { type: "addAtticArea", levelId, kind: "trunk", polygon })).toThrow(
      /top Level/,
    );
  });

  it("refuses a self-intersecting polygon", async () => {
    const { plan, levelId } = await bare();
    expect(() => applyEdit(plan, { type: "addAtticArea", levelId, kind: "trunk", polygon: bowtie })).toThrow(
      /intersect/,
    );
  });

  it("refuses a polygon that folds back on itself, repeats a corner or has fewer than 3 corners", async () => {
    const { plan, levelId } = await bare();
    const add = (polygon: Pt[]) => applyEdit(plan, { type: "addAtticArea", levelId, kind: "trunk", polygon });
    const fold = [
      { x: 0, y: 0 },
      { x: 2000, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 2000 },
    ];
    expect(() => add(fold)).toThrow(/intersect/);
    expect(() => add([...rect(0, 0, 2000, 2000), { x: 0, y: 2000 }])).toThrow(/same point/);
    expect(() => add(rect(0, 0, 2000, 2000).slice(0, 2))).toThrow(/polygon/i);
  });

  it("refuses an area under 0.05 m2 and accepts one just over", async () => {
    const { plan, levelId } = await bare();
    const add = (w: number, h: number) =>
      applyEdit(plan, { type: "addAtticArea", levelId, kind: "keep-out", polygon: rect(0, 0, w, h) });
    expect(() => add(200, 249)).toThrow(/0\.05 m/);
    expect(add(200, 250).atticAreas).toHaveLength(1);
  });

  it("measures the area whichever way the polygon is wound", async () => {
    const { plan, levelId } = await bare();
    const clockwise = [...square(0, 0, 1000)].reverse();
    const next = applyEdit(plan, { type: "addAtticArea", levelId, kind: "trunk", polygon: clockwise });
    expect(next.atticAreas).toHaveLength(1);
  });
});

describe("updateAtticArea", () => {
  const withArea = async (kind: "trunk" | "avoid" | "keep-out" = "avoid") => {
    const { plan, levelId } = await bare();
    const added = applyEdit(plan, { type: "addAtticArea", levelId, kind, polygon: square(0, 0, 1000) });
    return { plan: deepFreeze(added), id: added.atticAreas[0]!.id, levelId };
  };

  it("changes the polygon and keeps the ID and kind", async () => {
    const { plan, id } = await withArea();
    const polygon = square(500, 500, 2000);
    const next = applyEdit(plan, { type: "updateAtticArea", areaId: id, changes: { polygon } });
    expect(next.atticAreas[0]).toMatchObject({ id, kind: "avoid", polygon });
  });

  it("refuses a polygon the add would refuse, and an unknown area", async () => {
    const { plan, id } = await withArea();
    expect(() =>
      applyEdit(plan, { type: "updateAtticArea", areaId: id, changes: { polygon: bowtie } }),
    ).toThrow(/intersect/);
    expect(() =>
      applyEdit(plan, { type: "updateAtticArea", areaId: id, changes: { polygon: square(0, 0, 100) } }),
    ).toThrow(/0\.05 m/);
    expect(() => applyEdit(plan, { type: "updateAtticArea", areaId: "attic-area-99", changes: {} })).toThrow(
      /does not exist/,
    );
  });

  it("changes the kind keeping the ID, and drops dismissed Crossings when it stops being an Avoid area", async () => {
    const { plan, id } = await withArea("avoid");
    const dismissed: Plan = { ...plan, dismissedCrossings: [{ id: "crossing-x", atticAreaId: id }] };
    const keepOut = applyEdit(dismissed, {
      type: "updateAtticArea",
      areaId: id,
      changes: { kind: "keep-out" },
    });
    expect(keepOut.atticAreas[0]).toMatchObject({ id, kind: "keep-out" });
    expect(keepOut.dismissedCrossings).toEqual([]);

    const same = applyEdit(dismissed, { type: "updateAtticArea", areaId: id, changes: { kind: "avoid" } });
    expect(same.dismissedCrossings).toHaveLength(1);
  });
});

describe("deleteAtticArea", () => {
  it("removes the area and what hangs off it", async () => {
    const { plan, levelId } = await bare();
    const added = applyEdit(plan, {
      type: "addAtticArea",
      levelId,
      kind: "avoid",
      polygon: square(0, 0, 1000),
    });
    const id = added.atticAreas[0]!.id;
    const dismissed: Plan = { ...added, dismissedCrossings: [{ id: "crossing-x", atticAreaId: id }] };
    const next = applyEdit(dismissed, { type: "deleteAtticArea", areaId: id });
    expect(next.atticAreas).toEqual([]);
    expect(next.dismissedCrossings).toEqual([]);
    expect(() => applyEdit(next, { type: "deleteAtticArea", areaId: id })).toThrow(/does not exist/);
  });
});

/** A top Level with a 10 m by 6 m outline of faces and a 10 m by 6 m room. */
async function house(): Promise<{ plan: Plan; levelId: string }> {
  const { plan, levelId } = await bare();
  const withRoom: Plan = {
    ...plan,
    spaces: [
      ...plan.spaces,
      {
        id: "space-90",
        levelId,
        kind: "room",
        roomType: "living",
        name: "Room",
        polygon: { outline: rect(0, 0, 10000, 6000), holes: [] },
      },
    ],
  };
  return { plan: withRoom, levelId };
}

const outside = (plan: Plan) =>
  derive(plan).warnings.filter((w) => w.ruleId === "attic-area-outside-building");

describe("Warning: attic area outside the building", () => {
  it("fires when part of an area lies outside the building, and clears when it is moved inside", async () => {
    const { plan, levelId } = await house();
    const poking = applyEdit(plan, {
      type: "addAtticArea",
      levelId,
      kind: "trunk",
      polygon: rect(8000, 2000, 4000, 1000),
    });
    const id = poking.atticAreas[0]!.id;
    expect(outside(poking)).toMatchObject([
      { severity: "warning", objectIds: [id], message: "Attic area outside the building" },
    ]);

    const inside = applyEdit(poking, {
      type: "updateAtticArea",
      areaId: id,
      changes: { polygon: square(2000, 2000, 1000) },
    });
    expect(outside(inside)).toEqual([]);
  });

  it("does not fire for an area flush with the outline, or when there is no building yet", async () => {
    const { plan, levelId } = await house();
    const flush = applyEdit(plan, {
      type: "addAtticArea",
      levelId,
      kind: "keep-out",
      polygon: rect(0, 0, 10000, 1200),
    });
    expect(outside(flush)).toEqual([]);

    const empty = { ...flush, spaces: flush.spaces.filter((s) => s.kind === "outdoor") };
    expect(outside(empty)).toEqual([]);
  });

  it("fires for an area wholly outside, once per area", async () => {
    const { plan, levelId } = await house();
    const a = applyEdit(plan, {
      type: "addAtticArea",
      levelId,
      kind: "trunk",
      polygon: square(20000, 0, 1000),
    });
    const b = applyEdit(a, { type: "addAtticArea", levelId, kind: "avoid", polygon: square(30000, 0, 1000) });
    expect(outside(b).map((w) => w.objectIds)).toEqual([[a.atticAreas[0]!.id], [b.atticAreas[1]!.id]]);
  });

  it("fires when the area spans a gap in the building, not only at its boundary", async () => {
    const { plan, levelId } = await bare();
    const twoRooms: Plan = {
      ...plan,
      spaces: [
        ...plan.spaces,
        ...[rect(0, 0, 4000, 4000), rect(6000, 0, 4000, 4000)].map((outline, i) => ({
          id: `space-9${i}`,
          levelId,
          kind: "room" as const,
          roomType: "living" as const,
          name: "Room",
          polygon: { outline, holes: [] },
        })),
      ],
    };
    const across = applyEdit(twoRooms, {
      type: "addAtticArea",
      levelId,
      kind: "trunk",
      polygon: rect(1000, 1000, 8000, 1000),
    });
    expect(outside(across)).toHaveLength(1);
  });

  it("counts the paired Wall bands as part of the building", async () => {
    const { plan, levelId } = await house();
    // Two faces 300 mm apart along the east side of the room pair into a Wall band.
    const walled = applyEdit(plan, {
      type: "addWallFaces",
      levelId,
      faces: [
        { a: { x: 10000, y: 0 }, b: { x: 10000, y: 6000 } },
        { a: { x: 10300, y: 6000 }, b: { x: 10300, y: 0 } },
      ],
    });
    expect(walled.walls).toHaveLength(1);
    const inBand = applyEdit(walled, {
      type: "addAtticArea",
      levelId,
      kind: "trunk",
      polygon: rect(9500, 1000, 750, 1000),
    });
    expect(outside(inBand)).toEqual([]);
    const beyond = applyEdit(walled, {
      type: "addAtticArea",
      levelId,
      kind: "trunk",
      polygon: rect(9500, 1000, 1000, 1000),
    });
    expect(outside(beyond)).toHaveLength(1);
  });
});

describe("the building of a traced room", () => {
  /** Outer and inner faces 300 mm apart all round (10300 by 6300 outside), paired into four Walls, then a room traced inside. */
  async function traced(): Promise<{ plan: Plan; levelId: string }> {
    const { plan, levelId } = await bare();
    const faces = [
      [0, 0, 10300, 0],
      [10300, 0, 10300, 6300],
      [10300, 6300, 0, 6300],
      [0, 6300, 0, 0],
      [300, 300, 10000, 300],
      [10000, 300, 10000, 6000],
      [10000, 6000, 300, 6000],
      [300, 6000, 300, 300],
    ].map(([ax, ay, bx, by]) => ({ a: { x: ax!, y: ay! }, b: { x: bx!, y: by! } }));
    const walled = applyEdit(plan, { type: "addWallFaces", levelId, faces });
    const withRoom = applyEdit(walled, {
      type: "addRoom",
      levelId,
      point: { x: 5000, y: 3000 },
      name: "Hall",
    });
    return { plan: withRoom, levelId };
  }

  it("covers the walls and the room: an area to the outer faces is inside, one past them is outside", async () => {
    const { plan, levelId } = await traced();
    expect(plan.spaces.filter((s) => s.kind === "room")).toHaveLength(1);
    expect(plan.walls.filter((w) => w.faceIds.length === 2)).toHaveLength(4);
    const add = (kind: "trunk" | "keep-out", polygon: Pt[]) =>
      applyEdit(plan, { type: "addAtticArea", levelId, kind, polygon });

    expect(outside(add("trunk", rect(0, 0, 10300, 6300)))).toEqual([]);
    expect(outside(add("keep-out", rect(0, 0, 1000, 1000)))).toEqual([]);
    expect(outside(add("trunk", rect(9000, 5000, 1600, 1600)))).toHaveLength(1);
  });
});
