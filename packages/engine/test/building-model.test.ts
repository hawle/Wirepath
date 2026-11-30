import { describe, expect, it } from "vitest";
import {
  applyEdit,
  buildingModel,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  type Plan,
  type WallBand,
  wallId,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
/** The closed loop of faces through `pts`. */
const loop = (...pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));

const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;

/**
 * A frozen plan with one Level at `elevationMm` and a 6 m by 4 m box of 200 mm Walls: the outer
 * faces wall-face-1..4 (south, east, north, west) and the inner ones wall-face-5..8, and the room
 * inside them.
 */
const box = (elevationMm = 0): Plan => {
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: loop(P(0, 0), P(6000, 0), P(6000, 4000), P(0, 4000)),
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: loop(P(200, 200), P(5800, 200), P(5800, 3800), P(200, 3800)),
  });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: P(3000, 2000), name: "Room" });
  return deepFreeze(plan);
};
const base = box();

const SOUTH = wallId(["wall-face-1", "wall-face-5"]);
const EAST = wallId(["wall-face-2", "wall-face-6"]);

const wallsOf = (plan: Plan, levelId = "level-1"): readonly WallBand[] =>
  buildingModel(plan).levels.find((l) => l.levelId === levelId)!.walls;
const wall = (plan: Plan, id: string) => wallsOf(plan).find((w) => w.wallId === id)!;

/** The ring's corners as "x,y" strings, sorted, so the start and turn do not matter. */
const corners = (ring: readonly Pt[]) => ring.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).sort();

describe("buildingModel: Walls", () => {
  it("extrudes each two-face Wall's band from the Level's elevation to elevation + the Wall's height", () => {
    const plan = box(3000);
    const bands = wallsOf(plan);
    expect(bands.map((b) => b.wallId).sort()).toEqual(plan.walls.map((w) => w.id).sort());
    for (const b of bands) {
      expect(b.bottomMm).toBe(3000);
      expect(b.topMm).toBe(3000 + 2700);
    }
  });

  it("takes each Wall's own height", () => {
    const plan: Plan = {
      ...base,
      walls: base.walls.map((w) => (w.id === SOUTH ? { ...w, heightMm: 2400 } : w)),
    };
    expect(wall(plan, SOUTH).topMm).toBe(2400);
    expect(wall(plan, EAST).topMm).toBe(2700);
  });

  it("runs a band on to its face ends at a corner: a square overlapping block, not a mitre", () => {
    const south = wall(base, SOUTH);
    expect(corners(south.ring)).toEqual(corners([P(0, 0), P(6000, 0), P(6000, 200), P(0, 200)]));
    expect(south.lengthMm).toBe(6000);
    expect(south.thicknessMm).toBe(200);
    const east = wall(base, EAST);
    expect(corners(east.ring)).toEqual(corners([P(5800, 0), P(6000, 0), P(6000, 4000), P(5800, 4000)]));
  });

  it("gives the band's frame: origin and direction along it, normal across it toward the second face", () => {
    const south = wall(base, SOUTH);
    // The first face (wall-face-1) runs along +x at y = 0; its partner lies at y = 200.
    expect(south.origin).toEqual(P(0, 0));
    expect(south.direction).toEqual(P(1, 0));
    expect(south.normal.x).toBeCloseTo(0, 9);
    expect(south.normal.y).toBeCloseTo(1, 9);
  });

  it("gives a face in two Walls two bands", () => {
    // A 6 m face at y = 0 with two 2 m faces 200 mm above it, the gap between them unpaired.
    let plan = applyEdit(empty, {
      type: "addLevel",
      level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
    });
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [
        { a: P(0, 0), b: P(6000, 0) },
        { a: P(0, 200), b: P(2000, 200) },
        { a: P(4000, 200), b: P(6000, 200) },
      ],
    });
    const bands = wallsOf(plan);
    expect(bands.map((b) => b.wallId).sort()).toEqual(
      [wallId(["wall-face-1", "wall-face-2"]), wallId(["wall-face-1", "wall-face-3"])].sort(),
    );
    const [left, right] = [...bands].sort((a, b) => a.origin.x - b.origin.x);
    expect(corners(left!.ring)).toEqual(corners([P(0, 0), P(2000, 0), P(2000, 200), P(0, 200)]));
    expect(corners(right!.ring)).toEqual(corners([P(4000, 0), P(6000, 0), P(6000, 200), P(4000, 200)]));
  });

  it("leaves unpaired stretches out, and an Opening on one", () => {
    let plan = applyEdit(empty, {
      type: "addLevel",
      level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
    });
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: P(0, 0), b: P(4000, 0) }],
    });
    plan = applyEdit(plan, {
      type: "addOpening",
      wallFaceId: "wall-face-1",
      openingType: "door-90",
      offsetMm: 1000,
    });
    expect(plan.walls).toHaveLength(1);
    expect(wallsOf(plan)).toEqual([]);
  });
});

describe("buildingModel: Openings", () => {
  const addOpening = (plan: Plan, wallFaceId: string, openingType: string, offsetMm: number, values = {}) =>
    applyEdit(plan, { type: "addOpening", wallFaceId, openingType, offsetMm, ...values });

  it("cuts a door's hole from the floor to its height, with no glass", () => {
    // Door 90 is 900 x 2100; a sill given to a door is not used.
    const plan = addOpening(box(3000), "wall-face-1", "door-90", 1000, { sillMm: 300 });
    expect(wall(plan, SOUTH).holes).toEqual([
      {
        openingId: "opening-1",
        kind: "door",
        fromMm: 1000,
        toMm: 1900,
        bottomMm: 3000,
        topMm: 5100,
        glass: null,
      },
    ]);
  });

  it("cuts a window's hole from its sill to sill + height, with a glass pane halfway through the Wall", () => {
    // Window 120 is 1200 x 1200 with a 900 mm sill.
    const plan = addOpening(box(3000), "wall-face-1", "window-120", 2000);
    expect(wall(plan, SOUTH).holes).toEqual([
      {
        openingId: "opening-1",
        kind: "window",
        fromMm: 2000,
        toMm: 3200,
        bottomMm: 3900,
        topMm: 5100,
        glass: { a: P(2000, 100), b: P(3200, 100), bottomMm: 3900, topMm: 5100 },
      },
    ]);
  });

  it("places an Opening on the second face along the band, whichever way that face runs", () => {
    // wall-face-5 runs from (200, 200) along +x, so 1000 along it is x = 1200 on the band.
    const plan = addOpening(base, "wall-face-5", "door-80", 1000);
    const [hole] = wall(plan, SOUTH).holes;
    expect([hole!.fromMm, hole!.toMm]).toEqual([1200, 2000]);
    // wall-face-3 runs from (6000, 4000) along -x: 1000 along it is x = 5000, the door ends at 4100.
    const north = addOpening(base, "wall-face-3", "door-90", 1000);
    const band = wall(north, wallId(["wall-face-3", "wall-face-7"]));
    const at = (mm: number) => band.origin.x + band.direction.x * mm;
    expect([at(band.holes[0]!.fromMm), at(band.holes[0]!.toMm)].sort()).toEqual([4100, 5000]);
  });

  it("stops a hole at the top of the band", () => {
    const plan = addOpening(base, "wall-face-1", "window-120", 2000, { sillMm: 2000 });
    expect(wall(plan, SOUTH).holes[0]).toMatchObject({ bottomMm: 2000, topMm: 2700 });
  });
});

describe("buildingModel: floor slabs", () => {
  /** The box with a Level added at `elevationMm`, holding the same outer faces. */
  const twoLevels = (elevationMm: number, ceilingHeightMm = 2500) => {
    let plan = applyEdit(base, { type: "addLevel", level: { name: "Upper", elevationMm, ceilingHeightMm } });
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-2",
      faces: loop(P(0, 0), P(6000, 0), P(6000, 4000), P(0, 4000)),
    });
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-2",
      faces: loop(P(200, 200), P(5800, 200), P(5800, 3800), P(200, 3800)),
    });
    return plan;
  };
  const slab = (plan: Plan, levelId: string) =>
    buildingModel(plan).levels.find((l) => l.levelId === levelId)!.slab;

  it("gives the ground Level a fixed 200 mm slab shaped like the building outline", () => {
    const s = slab(box(500), "level-1")!;
    expect([s.bottomMm, s.topMm]).toEqual([300, 500]);
    // The room and the four Wall bands, as in buildingFootprint.
    expect(s.rings).toHaveLength(5);
    expect(s.rings.flat().every((p) => p.x >= 0 && p.x <= 6000 && p.y >= 0 && p.y <= 4000)).toBe(true);
  });

  it("fills the gap from the Level below's ceiling to the Level's floor", () => {
    // The ground ceiling is at 2700; the upper floor at 3000.
    const s = slab(twoLevels(3000), "level-2")!;
    expect([s.bottomMm, s.topMm]).toEqual([2700, 3000]);
  });

  it("has no slab when the gap is zero or negative", () => {
    expect(slab(twoLevels(2700), "level-2")).toBeNull();
    expect(slab(twoLevels(2600), "level-2")).toBeNull();
  });

  it("lists the Levels from the lowest up, measuring each slab from the Level below by elevation", () => {
    // A basement added after the ground floor, below it.
    const plan = applyEdit(base, {
      type: "addLevel",
      level: { name: "Basement", elevationMm: -3000, ceilingHeightMm: 2400 },
    });
    const model = buildingModel(plan);
    expect(model.levels.map((l) => l.levelId)).toEqual(["level-2", "level-1"]);
    expect(model.levels[1]!.slab).toMatchObject({ bottomMm: -600, topMm: 0 });
    // The basement has no building yet, so no slab.
    expect(model.levels[0]!.slab).toBeNull();
  });
});

describe("buildingModel: caching", () => {
  const withDoor = (plan: Plan) =>
    applyEdit(plan, {
      type: "addOpening",
      wallFaceId: "wall-face-1",
      openingType: "door-90",
      offsetMm: 1000,
    });

  it("returns the same model for the same Plan and a new one for an edited Plan", () => {
    const model = buildingModel(base);
    expect(buildingModel(base)).toBe(model);
    const edited = withDoor(base);
    expect(buildingModel(edited)).not.toBe(model);
    expect(wall(edited, SOUTH).holes).toHaveLength(1);
  });

  it("keeps the band objects of Walls the edit did not touch", () => {
    const edited = withDoor(base);
    expect(wall(edited, EAST)).toBe(wall(base, EAST));
    expect(wall(edited, SOUTH)).not.toBe(wall(base, SOUTH));
  });
});

describe("buildingModel on the sample", () => {
  it("draws every two-face Wall of the sample at its Level, with a hole for each Opening", async () => {
    const plan = (await createProjectFromSample(createMemoryFolder())).plan;
    const level = plan.levels[0]!;
    const [only] = buildingModel(plan).levels;
    expect(only!.walls).toHaveLength(plan.walls.filter((w) => w.faceIds.length === 2).length);
    for (const band of only!.walls) {
      expect(band.bottomMm).toBe(level.elevationMm);
      expect(band.thicknessMm).toBeCloseTo(plan.walls.find((w) => w.id === band.wallId)!.thicknessMm, 6);
    }
    const holes = only!.walls.flatMap((b) => b.holes.map((h) => h.openingId));
    expect(new Set(holes)).toEqual(new Set(plan.openings.map((o) => o.id)));
    expect(only!.slab).toMatchObject({ bottomMm: level.elevationMm - 200, topMm: level.elevationMm });
  });
});
