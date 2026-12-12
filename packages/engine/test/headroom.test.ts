import { describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProjectFromSample,
  derive,
  headroomAt,
  headroomBand,
  type Plan,
} from "../src/index.ts";

const sample = async (): Promise<Plan> => (await createProjectFromSample(createMemoryFolder())).plan;

/** A top Level with one 10 m by 6 m rectangle of faces, the long south and north faces as eaves. */
async function house(roof: { kind: "gable" | "flat"; pitchDegrees: number; kneeWallMm: number }) {
  const plan = await sample();
  const level = plan.levels[0]!;
  const faces = [
    { id: "wall-face-1", levelId: level.id, a: { x: 0, y: 0 }, b: { x: 10000, y: 0 } },
    { id: "wall-face-2", levelId: level.id, a: { x: 10000, y: 0 }, b: { x: 10000, y: 6000 } },
    { id: "wall-face-3", levelId: level.id, a: { x: 10000, y: 6000 }, b: { x: 0, y: 6000 } },
    { id: "wall-face-4", levelId: level.id, a: { x: 0, y: 6000 }, b: { x: 0, y: 0 } },
  ];
  const built: Plan = {
    ...plan,
    wallFaces: faces,
    walls: [],
    openings: [],
    devices: [],
    spaces: plan.spaces.filter((s) => s.kind === "outdoor"),
    levels: [{ ...level, roof: { ...roof, eaveWallFaceIds: ["wall-face-1", "wall-face-3"] } }],
  };
  return { plan: built, levelId: level.id };
}

const withUpperLevel = (plan: Plan): Plan =>
  applyEdit(plan, {
    type: "addLevel",
    level: { name: "Upper", elevationMm: plan.levels[0]!.elevationMm + 3000, ceilingHeightMm: 2500 },
  });

const withoutRoof = (plan: Plan): Plan => {
  const { roof: _roof, ...level } = plan.levels[0]!;
  return { ...plan, levels: [level] };
};

describe("headroomAt", () => {
  it("on a gable roof is the knee wall plus tan(pitch) times the distance to the nearest eave face", async () => {
    const { plan, levelId } = await house({ kind: "gable", pitchDegrees: 45, kneeWallMm: 300 });
    // 1 m from the south eave: 300 + tan(45 degrees) x 1000.
    expect(headroomAt(plan, levelId, { x: 5000, y: 1000 })).toBeCloseTo(1300, 6);
    // On the eave face: the knee wall height.
    expect(headroomAt(plan, levelId, { x: 5000, y: 0 })).toBeCloseTo(300, 6);
    // The ridge, 3 m from both eaves.
    expect(headroomAt(plan, levelId, { x: 5000, y: 3000 })).toBeCloseTo(3300, 6);
    // Nearer to the north eave, so measured from it.
    expect(headroomAt(plan, levelId, { x: 5000, y: 5500 })).toBeCloseTo(800, 6);
  });

  it("uses the pitch", async () => {
    const { plan, levelId } = await house({ kind: "gable", pitchDegrees: 30, kneeWallMm: 0 });
    expect(headroomAt(plan, levelId, { x: 2000, y: 2000 })).toBeCloseTo(1154.7, 1);
  });

  it("measures the distance to the end of an eave face, not to its extension", async () => {
    const { plan, levelId } = await house({ kind: "gable", pitchDegrees: 45, kneeWallMm: 0 });
    // 1 m beyond the east end of the south eave, level with it.
    expect(headroomAt(plan, levelId, { x: 11000, y: 0 })).toBeCloseTo(1000, 6);
  });

  it("on a flat roof is the knee wall height everywhere", async () => {
    const { plan, levelId } = await house({ kind: "flat", pitchDegrees: 45, kneeWallMm: 1800 });
    expect(headroomAt(plan, levelId, { x: 5000, y: 3000 })).toBe(1800);
    expect(headroomAt(plan, levelId, { x: 100, y: 100 })).toBe(1800);
  });

  it("is null where nothing defines it: no roof, or a gable roof without eaves", async () => {
    const { plan, levelId } = await house({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
    const level = plan.levels[0]!;
    const bare: Plan = { ...plan, levels: [{ ...level, roof: { ...level.roof!, eaveWallFaceIds: [] } }] };
    expect(headroomAt(bare, levelId, { x: 5000, y: 1000 })).toBeNull();
    expect(headroomAt(withoutRoof(plan), levelId, { x: 5000, y: 1000 })).toBeNull();
  });
});

describe("headroomBand", () => {
  it("sorts a height into no access (below 0.5 m), crawl (0.5 to 1.2 m) and walk (above 1.2 m)", () => {
    expect(headroomBand(0)).toBe("none");
    expect(headroomBand(499)).toBe("none");
    expect(headroomBand(500)).toBe("crawl");
    expect(headroomBand(1199)).toBe("crawl");
    expect(headroomBand(1200)).toBe("walk");
    expect(headroomBand(2500)).toBe("walk");
  });
});

describe("setRoof", () => {
  it("changes kind, pitch and knee wall height of the top Level's roof", async () => {
    const plan = await sample();
    const levelId = plan.levels[0]!.id;
    const next = applyEdit(plan, {
      type: "setRoof",
      levelId,
      changes: { kind: "flat", pitchDegrees: 20, kneeWallMm: 900 },
    });
    expect(next.levels[0]!.roof).toMatchObject({ kind: "flat", pitchDegrees: 20, kneeWallMm: 900 });
    expect(next.levels[0]!.roof!.eaveWallFaceIds).toEqual(plan.levels[0]!.roof!.eaveWallFaceIds);
    expect(plan.levels[0]!.roof!.kind).toBe("gable");
  });

  it("saves the default roof for a top Level with none saved, its Eave faces still proposed", async () => {
    const plan = withoutRoof(await sample());
    const next = applyEdit(plan, { type: "setRoof", levelId: plan.levels[0]!.id, changes: {} });
    expect(next.levels[0]!.roof).toEqual({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
  });

  it("refuses a pitch outside 0 to 90 degrees", async () => {
    const plan = await sample();
    expect(() =>
      applyEdit(plan, { type: "setRoof", levelId: plan.levels[0]!.id, changes: { pitchDegrees: 95 } }),
    ).toThrow(/roof/i);
  });

  it("refuses a Level that is not the top Level", async () => {
    const plan = await sample();
    const upper = withUpperLevel(plan);
    expect(() =>
      applyEdit(upper, { type: "setRoof", levelId: plan.levels[0]!.id, changes: { kneeWallMm: 100 } }),
    ).toThrow(/top Level/);
  });
});

describe("setEaveFace", () => {
  it("marks a face as an Eave face and unmarks it again", async () => {
    const { plan, levelId } = await house({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
    const eaves = (p: Plan) => p.levels.find((l) => l.id === levelId)!.roof!.eaveWallFaceIds;
    const on = applyEdit(plan, { type: "setEaveFace", faceId: "wall-face-2", eave: true });
    expect(eaves(on)).toEqual(["wall-face-1", "wall-face-3", "wall-face-2"]);
    const off = applyEdit(on, { type: "setEaveFace", faceId: "wall-face-1", eave: false });
    expect(eaves(off)).toEqual(["wall-face-3", "wall-face-2"]);
    expect(applyEdit(plan, { type: "setEaveFace", faceId: "wall-face-1", eave: true })).toBe(plan);
  });

  it("refuses a face that does not exist", async () => {
    const plan = await sample();
    expect(() => applyEdit(plan, { type: "setEaveFace", faceId: "wall-face-999", eave: true })).toThrow(
      /does not exist/,
    );
  });

  it("refuses a face that is not on the top Level", async () => {
    const plan = await sample();
    const faceId = plan.wallFaces[0]!.id;
    expect(() => applyEdit(withUpperLevel(plan), { type: "setEaveFace", faceId, eave: true })).toThrow(
      /top Level/,
    );
  });

  it("starts a default gable roof, Locked with that face, where the walls propose none", async () => {
    // A single loop of faces has no outer Wall faces, so no roof is proposed for it.
    const { plan } = await house({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
    const next = applyEdit(withoutRoof(plan), { type: "setEaveFace", faceId: "wall-face-2", eave: true });
    expect(next.levels[0]!.roof).toEqual({
      kind: "gable",
      pitchDegrees: 35,
      kneeWallMm: 300,
      eaveWallFaceIds: ["wall-face-2"],
    });
  });

  it("is dropped with the face when the face is deleted", async () => {
    const { plan, levelId } = await house({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
    const next = applyEdit(plan, { type: "deleteWallFaces", faceIds: ["wall-face-1"] });
    expect(next.levels.find((l) => l.id === levelId)!.roof!.eaveWallFaceIds).toEqual(["wall-face-3"]);
  });
});

describe("the roof-has-no-eaves Warning", () => {
  const raised = (plan: Plan) => derive(plan).warnings.filter((w) => w.ruleId === "roof-no-eaves");
  const clearEaves = (plan: Plan) =>
    ["wall-face-1", "wall-face-3"].reduce(
      (p, faceId) => applyEdit(p, { type: "setEaveFace", faceId, eave: false }),
      plan,
    );

  it("fires on a gable roof without eaves and clears once one is set", async () => {
    const { plan, levelId } = await house({ kind: "gable", pitchDegrees: 35, kneeWallMm: 300 });
    expect(raised(plan)).toEqual([]);
    const bare = clearEaves(plan);
    expect(raised(bare)).toEqual([
      expect.objectContaining({ severity: "warning", objectIds: [levelId], message: "Roof has no eaves" }),
    ]);
    expect(raised(applyEdit(bare, { type: "setEaveFace", faceId: "wall-face-2", eave: true }))).toEqual([]);
  });

  it("does not fire on a flat roof", async () => {
    const { plan } = await house({ kind: "flat", pitchDegrees: 35, kneeWallMm: 300 });
    expect(raised(clearEaves(plan))).toEqual([]);
  });

  it("does not fire while the Level has no Wall faces", async () => {
    const plan = await sample();
    const level = plan.levels[0]!;
    const empty: Plan = {
      ...plan,
      wallFaces: [],
      walls: [],
      openings: [],
      devices: [],
      levels: [{ ...level, roof: { ...level.roof!, eaveWallFaceIds: [] } }],
    };
    expect(raised(empty)).toEqual([]);
  });
});
