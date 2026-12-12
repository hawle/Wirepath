import { describe, expect, it } from "vitest";
import {
  applyEdit,
  buildingModel,
  buildRoutingInput,
  createMemoryFolder,
  createProject,
  derive,
  levelRoof,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
/** The closed loop of faces through `pts`. */
const loop = (pts: readonly Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));

const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;

/**
 * One Level with a house of 200 mm Walls: the outer loop of faces through `outer` (wall-face-1,
 * wall-face-2, ... in that order), the inner loop through `inner`, and the room inside. No roof
 * saved.
 */
function house(outer: readonly Pt[], inner: readonly Pt[]): Plan {
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: loop(outer) });
  plan = applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: loop(inner) });
  return deepFreeze(plan);
}

/** A 10 m by 6 m rectangle: wall-face-1 north, 2 east, 3 south, 4 west (y grows southwards). */
const rectangle = () =>
  house(
    [P(0, 0), P(10000, 0), P(10000, 6000), P(0, 6000)],
    [P(200, 200), P(9800, 200), P(9800, 5800), P(200, 5800)],
  );

describe("the roof Proposal", () => {
  it("gives a top Level with outer Wall faces a 35° gable roof with eaves on the two long sides", () => {
    expect(levelRoof(rectangle(), "level-1")).toEqual({
      kind: "gable",
      pitchDegrees: 35,
      kneeWallMm: 300,
      eaveWallFaceIds: ["wall-face-1", "wall-face-3"],
      eavesLocked: false,
    });
  });

  it("gives an L-shaped house every outer face parallel to its main axis", () => {
    // 12 m by 10 m overall: the north side, the inner corner's south side, the wing's south end.
    const plan = house(
      [P(0, 0), P(12000, 0), P(12000, 6000), P(5000, 6000), P(5000, 10000), P(0, 10000)],
      [P(200, 200), P(11800, 200), P(11800, 5800), P(4800, 5800), P(4800, 9800), P(200, 9800)],
    );
    expect(levelRoof(plan, "level-1")!.eaveWallFaceIds).toEqual([
      "wall-face-1",
      "wall-face-3",
      "wall-face-5",
    ]);
  });

  it("follows a house drawn at an angle: its long sides, turned 30°", () => {
    // The 10 m by 6 m rectangle turned 30° about the origin, rounded to whole mm.
    const plan = house(
      [P(0, 0), P(8660, 5000), P(5660, 10196), P(-3000, 5196)],
      [P(73, 273), P(8387, 5073), P(5587, 9923), P(-2727, 5123)],
    );
    expect(levelRoof(plan, "level-1")!.eaveWallFaceIds).toEqual(["wall-face-1", "wall-face-3"]);
  });

  it("leaves out a face at an angle to the long axis: a corner cut at 45° is a gable end", () => {
    const plan = house(
      [P(0, 0), P(10000, 0), P(10000, 4000), P(8000, 6000), P(0, 6000)],
      [P(200, 200), P(9800, 200), P(9800, 3917), P(7917, 5800), P(200, 5800)],
    );
    expect(levelRoof(plan, "level-1")!.eaveWallFaceIds).toEqual(["wall-face-1", "wall-face-4"]);
  });

  it("takes faces within about 10° of the long axis, not those further off", () => {
    // A 10 m by 6 m house narrowing to the east: its north face runs 8° off the long axis, its
    // south face 11.9° off.
    const plan = house(
      [P(0, 0), P(10000, 1405), P(10000, 3900), P(0, 6000)],
      [P(200, 230), P(9800, 1579), P(9800, 3738), P(200, 5754)],
    );
    expect(levelRoof(plan, "level-1")!.eaveWallFaceIds).toEqual(["wall-face-1"]);
  });

  it("goes by the Walls: a line on its own (a fence, say) neither turns the axis nor carries an eave", () => {
    const plan = applyEdit(rectangle(), {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: P(15000, -5000), b: P(15000, 15000) }],
    });
    expect(levelRoof(plan, "level-1")!.eaveWallFaceIds).toEqual(["wall-face-1", "wall-face-3"]);
  });

  it("gives no roof to a top Level whose faces make no Walls yet", () => {
    let plan = applyEdit(empty, {
      type: "addLevel",
      level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
    });
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: P(0, 0), b: P(5000, 0) }],
    });
    expect(levelRoof(plan, "level-1")).toBeNull();
  });
});

/** The rectangle stretched 8 m southwards, by moving its outer and inner south faces: now 10 m by 14 m. */
const stretched = (plan: Plan) =>
  applyEdit(applyEdit(plan, { type: "moveFace", faceId: "wall-face-3", distanceMm: -8000 }), {
    type: "moveFace",
    faceId: "wall-face-7",
    distanceMm: -8000,
  });

describe("Locked Eave faces", () => {
  it("follow wall edits while unlocked: stretched the other way, the house gets its new long sides", () => {
    expect(levelRoof(stretched(rectangle()), "level-1")!.eaveWallFaceIds).toEqual([
      "wall-face-2",
      "wall-face-4",
    ]);
  });

  it("lock when the user picks one: the proposed ones and the picked one, saved in the plan", () => {
    const picked = applyEdit(rectangle(), { type: "setEaveFace", faceId: "wall-face-2", eave: true });
    expect(levelRoof(picked, "level-1")).toMatchObject({
      eaveWallFaceIds: ["wall-face-1", "wall-face-3", "wall-face-2"],
      eavesLocked: true,
    });
    expect(picked.levels[0]!.roof).toEqual({
      kind: "gable",
      pitchDegrees: 35,
      kneeWallMm: 300,
      eaveWallFaceIds: ["wall-face-1", "wall-face-3", "wall-face-2"],
    });
  });

  it("lock when the user unpicks one, and later wall edits leave them as they are", () => {
    const unpicked = applyEdit(rectangle(), { type: "setEaveFace", faceId: "wall-face-3", eave: false });
    expect(levelRoof(unpicked, "level-1")).toMatchObject({
      eaveWallFaceIds: ["wall-face-1"],
      eavesLocked: true,
    });
    expect(levelRoof(stretched(unpicked), "level-1")).toMatchObject({
      eaveWallFaceIds: ["wall-face-1"],
      eavesLocked: true,
    });
  });

  it("go back to the Proposal when unlocked", () => {
    const locked = stretched(
      applyEdit(rectangle(), { type: "setEaveFace", faceId: "wall-face-3", eave: false }),
    );
    const unlocked = applyEdit(locked, { type: "setEaveFaces", levelId: "level-1", faceIds: null });
    expect(levelRoof(unlocked, "level-1")).toMatchObject({
      eaveWallFaceIds: ["wall-face-2", "wall-face-4"],
      eavesLocked: false,
    });
    expect(unlocked.levels[0]!.roof).toEqual({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
  });

  it("lock as given with setEaveFaces, which checks the faces", () => {
    const plan = rectangle();
    const given = applyEdit(plan, {
      type: "setEaveFaces",
      levelId: "level-1",
      faceIds: ["wall-face-4", "wall-face-2"],
    });
    expect(levelRoof(given, "level-1")).toMatchObject({
      eaveWallFaceIds: ["wall-face-4", "wall-face-2"],
      eavesLocked: true,
    });
    expect(() =>
      applyEdit(plan, { type: "setEaveFaces", levelId: "level-1", faceIds: ["wall-face-99"] }),
    ).toThrow(/wall-face-99/);
  });
});

describe("what reads the proposed roof", () => {
  const roofWarnings = (plan: Plan) => derive(plan).warnings.filter((w) => w.ruleId === "roof-no-eaves");

  it("the router: Headroom from the proposed Eave faces", () => {
    const headroom = buildRoutingInput(rectangle()).attic!.headroom;
    expect(headroom).toMatchObject({
      kind: "eaves",
      eaves: [
        { a: P(0, 0), b: P(10000, 0) },
        { a: P(10000, 6000), b: P(0, 6000) },
      ],
    });
  });

  it("the 3D view: a roof surface with knee walls on the proposed Eave faces", () => {
    const roof = buildingModel(rectangle()).roof!;
    expect(roof.surface).not.toBeNull();
    const knees = roof.shell.filter((w) => w.kind === "knee-wall").map((w) => w.faceId);
    expect(knees.sort()).toEqual(["wall-face-1", "wall-face-3"]);
  });

  it("the Roof has no eaves Warning: not for a proposed roof, but for Locked Eave faces all cleared", () => {
    expect(roofWarnings(rectangle())).toEqual([]);
    const cleared = ["wall-face-1", "wall-face-3"].reduce(
      (plan, faceId) => applyEdit(plan, { type: "setEaveFace", faceId, eave: false }),
      rectangle(),
    );
    expect(roofWarnings(cleared)).toMatchObject([{ objectIds: ["level-1"], message: "Roof has no eaves" }]);
    expect(
      roofWarnings(applyEdit(cleared, { type: "setRoof", levelId: "level-1", changes: { kind: "flat" } })),
    ).toEqual([]);
  });
});

describe("the roof of a new top Level", () => {
  /** The rectangle with a Level added above it, and a 6 m by 8 m house of Walls drawn on that. */
  const withUpperFloor = (plan: Plan) => {
    let next = applyEdit(plan, {
      type: "addLevel",
      level: { name: "Upper floor", elevationMm: 3000, ceilingHeightMm: 2500 },
    });
    const outer = [P(0, 0), P(6000, 0), P(6000, 8000), P(0, 8000)];
    const inner = [P(200, 200), P(5800, 200), P(5800, 7800), P(200, 7800)];
    next = applyEdit(next, { type: "addWallFaces", levelId: "level-2", faces: loop(outer) });
    return applyEdit(next, { type: "addWallFaces", levelId: "level-2", faces: loop(inner) });
  };

  it("moves up with the user's pitch and Knee wall height, its Eave faces proposed afresh there", () => {
    let plan = applyEdit(rectangle(), { type: "setRoof", levelId: "level-1", changes: { pitchDegrees: 45 } });
    plan = applyEdit(plan, { type: "setEaveFace", faceId: "wall-face-2", eave: true });
    const upper = withUpperFloor(plan);
    expect(levelRoof(upper, "level-1")).toBeNull();
    expect(upper.levels[0]!.roof).toBeUndefined();
    // The upper house's long sides are its east and west faces (wall-face-10 and wall-face-12).
    expect(levelRoof(upper, "level-2")).toEqual({
      kind: "gable",
      pitchDegrees: 45,
      kneeWallMm: 300,
      eaveWallFaceIds: ["wall-face-10", "wall-face-12"],
      eavesLocked: false,
    });
  });

  it("is proposed there when the Level below had nothing saved", () => {
    const upper = withUpperFloor(rectangle());
    expect(levelRoof(upper, "level-1")).toBeNull();
    expect(levelRoof(upper, "level-2")).toMatchObject({
      pitchDegrees: 35,
      eaveWallFaceIds: ["wall-face-10", "wall-face-12"],
      eavesLocked: false,
    });
  });
});
