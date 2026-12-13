import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyEdit,
  buildingModel,
  createMemoryFolder,
  createProject,
  derive,
  headroomAt,
  type Plan,
  type RoofModel,
} from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
/** The closed loop of faces through `pts`. */
const loop = (...pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));

const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;

/**
 * One Level at elevation 3000 (ceiling 2700, cable plane 2950 above the floor) with a 6 m by 4 m
 * box of 200 mm Walls: the outer faces wall-face-1..4 (south, east, north, west), the inner ones
 * wall-face-5..8, and the room inside them. No roof saved: the tool proposes the default one, its
 * eaves on the long south and north outer faces.
 */
const box = (): Plan => {
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 3000, ceilingHeightMm: 2700 },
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
const bare = box();
const PLANE = 3000 + 2950;

/** The box with a gable roof (eaves on the long south and north outer faces). */
const gable = (pitchDegrees = 35, kneeWallMm = 300): Plan => {
  let plan = applyEdit(bare, {
    type: "setRoof",
    levelId: "level-1",
    changes: { kind: "gable", pitchDegrees, kneeWallMm },
  });
  plan = applyEdit(plan, { type: "setEaveFace", faceId: "wall-face-1", eave: true });
  plan = applyEdit(plan, { type: "setEaveFace", faceId: "wall-face-3", eave: true });
  return deepFreeze(plan);
};

const roofOf = (plan: Plan): RoofModel => buildingModel(plan).roof!;

/** Every vertex of the surface grid that a cell inside the building uses. */
function insideVertices(roof: RoofModel): { p: Pt; heightMm: number }[] {
  const s = roof.surface!;
  const out: { p: Pt; heightMm: number }[] = [];
  for (let j = 0; j < s.rows; j++)
    for (let i = 0; i < s.columns; i++) {
      if (s.inside[j * s.columns + i] !== 1) continue;
      const k = j * (s.columns + 1) + i;
      out.push({ p: P(s.originX + i * s.cellXMm, s.originY + j * s.cellYMm), heightMm: s.heightsMm[k]! });
    }
  return out;
}

describe("buildingModel: roof surface", () => {
  it("is a grid of about 100 mm cells over the building outline", () => {
    const s = roofOf(gable()).surface!;
    expect(s.originX).toBe(0);
    expect(s.originY).toBe(0);
    expect(s.columns).toBe(60);
    expect(s.rows).toBe(40);
    expect(s.cellXMm).toBeCloseTo(100, 6);
    expect(s.cellYMm).toBeCloseTo(100, 6);
    expect(s.heightsMm).toHaveLength(61 * 41);
    // Every cell of a filled rectangle is inside.
    expect([...s.inside].every((v) => v === 1)).toBe(true);
  });

  it("has height = cable plane + headroomAt at every grid point", () => {
    const plan = gable(35, 300);
    const vertices = insideVertices(roofOf(plan));
    expect(vertices.length).toBeGreaterThan(1000);
    for (const { p, heightMm } of vertices) expect(heightMm).toBe(PLANE + headroomAt(plan, "level-1", p)!);
    // Worked example: the ridge, 2 m from both eaves, is 300 + tan(35 degrees) x 2000 above the plane.
    const ridge = vertices.find(({ p }) => p.x === 3000 && p.y === 2000)!;
    expect(ridge.heightMm).toBeCloseTo(PLANE + 300 + 1400.4, 0);
  });

  it("leaves out the cells outside the building", () => {
    // An L: a 6 m by 4 m wing and a 2 m by 2 m one at its north-east; the north-west is outside.
    let plan = applyEdit(empty, {
      type: "addLevel",
      level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
    });
    const L = (d: number) =>
      loop(
        P(d, d),
        P(6000 - d, d),
        P(6000 - d, 6000 - d),
        P(4000 + d, 6000 - d),
        P(4000 + d, 4000 - d),
        P(d, 4000 - d),
      );
    plan = applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: L(0) });
    plan = applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: L(200) });
    plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: P(3000, 2000), name: "Room" });
    plan = applyEdit(plan, {
      type: "setRoof",
      levelId: "level-1",
      changes: { kind: "flat", kneeWallMm: 1000 },
    });
    const s = roofOf(plan).surface!;
    expect([s.columns, s.rows]).toEqual([60, 60]);
    const cellAt = (x: number, y: number) =>
      s.inside[Math.floor((y - s.originY) / s.cellYMm) * s.columns + Math.floor((x - s.originX) / s.cellXMm)];
    expect(cellAt(1000, 5000)).toBe(0);
    expect(cellAt(3950, 5000)).toBe(0);
    expect(cellAt(1000, 1000)).toBe(1);
    expect(cellAt(5000, 5000)).toBe(1); // the small wing's room
    expect(cellAt(4050, 5000)).toBe(1); // its west Wall's band
  });
});

describe("buildingModel: attic floor", () => {
  it("is a slab of the building outline from the top Level's ceiling to the cable plane", () => {
    const floor = roofOf(bare).atticFloor!;
    expect(floor.levelId).toBe("level-1");
    expect(floor.bottomMm).toBe(3000 + 2700);
    expect(floor.topMm).toBe(PLANE);
    expect(floor.rings.length).toBeGreaterThan(0);
    expect(roofOf(bare).cablePlaneMm).toBe(PLANE);
  });

  it("is absent when the cable plane is at or below the ceiling", () => {
    const level = bare.levels[0]!;
    const low: Plan = { ...bare, levels: [{ ...level, atticCablePlaneMm: level.ceilingHeightMm }] };
    expect(roofOf(low).atticFloor).toBeNull();
  });

  it("belongs to the top Level only", () => {
    const plan = applyEdit(bare, {
      type: "addLevel",
      level: { name: "Upper", elevationMm: 6000, ceilingHeightMm: 2500 },
    });
    expect(roofOf(plan).levelId).toBe("level-2");
    // The new Level has no building yet, so it has no attic floor.
    expect(roofOf(plan).atticFloor).toBeNull();
  });
});

describe("buildingModel: roof shell", () => {
  it("has a knee wall on each Eave face and a gable infill on each other outer face", () => {
    const plan = gable(35, 300);
    const shell = roofOf(plan).shell;
    const kinds = Object.fromEntries(shell.map((w) => [w.faceId, w.kind]));
    expect(kinds).toEqual({
      "wall-face-1": "knee-wall",
      "wall-face-2": "gable-infill",
      "wall-face-3": "knee-wall",
      "wall-face-4": "gable-infill",
    });
    for (const w of shell) expect(w.bottomMm).toBe(PLANE);
    const south = shell.find((w) => w.faceId === "wall-face-1")!;
    expect(south.profile.every((q) => q.topMm === PLANE + 300)).toBe(true);
    expect(south.profile[0]).toMatchObject({ x: 0, y: 0 });
    expect(south.profile.at(-1)).toMatchObject({ x: 6000, y: 0 });
    // The gable end follows the roof line: highest at its middle, the ridge.
    const east = shell.find((w) => w.faceId === "wall-face-2")!;
    for (const q of east.profile) expect(q.topMm).toBe(PLANE + headroomAt(plan, "level-1", q)!);
    const top = Math.max(...east.profile.map((q) => q.topMm));
    expect(top).toBeCloseTo(PLANE + 300 + 1400.4, 0);
    // Sampled at most every 200 mm.
    expect(east.profile.length).toBeGreaterThanOrEqual(21);
  });

  it("draws a flat roof as a lid at the knee wall height with walls up to it", () => {
    const plan = applyEdit(bare, {
      type: "setRoof",
      levelId: "level-1",
      changes: { kind: "flat", kneeWallMm: 1200 },
    });
    const roof = roofOf(plan);
    expect([...roof.surface!.heightsMm].every((h) => h === PLANE + 1200)).toBe(true);
    expect(roof.shell.map((w) => w.faceId).sort()).toEqual([
      "wall-face-1",
      "wall-face-2",
      "wall-face-3",
      "wall-face-4",
    ]);
    for (const w of roof.shell) expect(w.profile.every((q) => q.topMm === PLANE + 1200)).toBe(true);
  });

  it("is nothing above the attic floor for a gable whose Locked Eave faces are all cleared", () => {
    const noEaves = applyEdit(bare, { type: "setEaveFaces", levelId: "level-1", faceIds: [] });
    const roof = roofOf(noEaves);
    expect(roof.surface).toBeNull();
    expect(roof.shell).toEqual([]);
    expect(roof.atticFloor).not.toBeNull();
  });
});

describe("buildingModel: the 10 m cut-off", () => {
  it("cuts the roof off at 10 m above the cable plane and says so", () => {
    const steep = roofOf(gable(85, 300));
    expect(steep.tooSteep).toBe(true);
    const heights = [...steep.surface!.heightsMm];
    expect(Math.max(...heights)).toBe(PLANE + 10_000);
    for (const w of steep.shell)
      for (const q of w.profile) expect(q.topMm).toBeLessThanOrEqual(PLANE + 10_000);
    expect(roofOf(gable(35, 300)).tooSteep).toBe(false);
  });

  it("cuts a flat roof's lid off too", () => {
    const plan = applyEdit(bare, {
      type: "setRoof",
      levelId: "level-1",
      changes: { kind: "flat", kneeWallMm: 12_000 },
    });
    expect(roofOf(plan).tooSteep).toBe(true);
    expect([...roofOf(plan).surface!.heightsMm].every((h) => h === PLANE + 10_000)).toBe(true);
  });
});

describe("buildingModel: attic areas", () => {
  it("lies flat on the cable plane, the strongest kind last (on top)", () => {
    let plan = bare;
    for (const kind of ["keep-out", "trunk", "avoid"] as const) {
      plan = applyEdit(plan, {
        type: "addAtticArea",
        levelId: "level-1",
        kind,
        polygon: [P(1000, 1000), P(3000, 1000), P(3000, 3000), P(1000, 3000)],
      });
    }
    const areas = roofOf(plan).atticAreas;
    expect(areas.map((a) => a.kind)).toEqual(["trunk", "avoid", "keep-out"]);
    for (const a of areas) expect(a.heightMm).toBe(PLANE);
    expect(areas[0]!.polygon).toEqual(plan.atticAreas.find((a) => a.kind === "trunk")!.polygon);
    expect(areas.map((a) => a.atticAreaId).sort()).toEqual(plan.atticAreas.map((a) => a.id).sort());
  });
});

describe("buildingModel: roof reuse", () => {
  it("keeps the roof object while nothing it is built from changes", () => {
    const plan = gable();
    const renamed: Plan = { ...plan, name: "Renamed" };
    expect(roofOf(renamed)).toBe(roofOf(plan));
    const pitched = applyEdit(plan, { type: "setRoof", levelId: "level-1", changes: { pitchDegrees: 40 } });
    expect(roofOf(pitched)).not.toBe(roofOf(plan));
  });

  it("is null for a Plan with no Levels", () => {
    expect(buildingModel(empty).roof).toBeNull();
  });
});

describe('Warning rule "Roof too steep to draw"', () => {
  const steepWarnings = (plan: Plan) => derive(plan).warnings.filter((w) => w.ruleId === "roof-too-steep");

  it("is raised on the top Level when its roof would rise more than 10 m above the cable plane", () => {
    // 4 m deep, eaves 2 m from the ridge: 300 + tan(80 degrees) x 2000 is about 11.6 m.
    expect(steepWarnings(gable(80))).toEqual([
      expect.objectContaining({
        severity: "warning",
        objectIds: ["level-1"],
        message: "Roof too steep to draw",
      }),
    ]);
  });

  it("clears with the pitch, which it never changes", () => {
    const steep = gable(80);
    const fixed = applyEdit(steep, { type: "setRoof", levelId: "level-1", changes: { pitchDegrees: 70 } });
    // 300 + tan(70 degrees) x 2000 is about 5.8 m.
    expect(steepWarnings(fixed)).toEqual([]);
    expect(steep.levels[0]!.roof!.pitchDegrees).toBe(80);
    expect(steepWarnings(gable(35))).toEqual([]);
  });

  it("is raised for a flat roof whose knee wall is over 10 m, and never without eaves", () => {
    const flat = applyEdit(bare, {
      type: "setRoof",
      levelId: "level-1",
      changes: { kind: "flat", kneeWallMm: 10_500 },
    });
    expect(steepWarnings(flat)).toHaveLength(1);
    const steep = applyEdit(bare, { type: "setRoof", levelId: "level-1", changes: { pitchDegrees: 89 } });
    expect(steepWarnings(steep)).toHaveLength(1);
    const noEaves = applyEdit(steep, { type: "setEaveFaces", levelId: "level-1", faceIds: [] });
    expect(steepWarnings(noEaves)).toEqual([]);
    expect(steepWarnings(bare)).toEqual([]);
  });
});

describe("buildingModel: roof speed", () => {
  it("builds fp-02's roof in under 20 ms", () => {
    const json = JSON.parse(
      readFileSync(new URL("../../app/e2e/fixtures/houses/fp02.plan.json", import.meta.url), "utf8"),
    );
    const plan = parseAnyPlan(json).plan;
    // Warm up the Walls and derived rooms, then time fresh roofs (a new roof each time).
    expect(buildingModel(plan).roof!.surface).not.toBeNull();
    const times: number[] = [];
    for (let n = 1; n <= 5; n++) {
      const level = plan.levels[0]!;
      const changed: Plan = {
        ...plan,
        levels: [{ ...level, roof: { ...level.roof!, kneeWallMm: 150 + n } }],
      };
      const start = performance.now();
      const roof = buildingModel(changed).roof!;
      times.push(performance.now() - start);
      expect(roof.tooSteep).toBe(false);
    }
    expect(Math.min(...times)).toBeLessThan(20);
  });
});
