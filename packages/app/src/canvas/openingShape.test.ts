import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { openingShape } from "./openingShape.ts";

/** A Wall: face 1 along y = 0 (x 0 to 5000) and face 2 along y = 200 the other way, plus a lone face at y = 4000. */
const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
const base: Plan = applyEdit(
  applyEdit(empty, { type: "addLevel", level: { name: "G", elevationMm: 0, ceilingHeightMm: 2700 } }),
  {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 5000, y: 0 } },
      { a: { x: 5000, y: 200 }, b: { x: 0, y: 200 } },
      { a: { x: 0, y: 4000 }, b: { x: 3000, y: 4000 } },
    ],
  },
);

const shapeOf = (face: string, type: string, values: object = {}, offsetMm = 1000) => {
  const plan = applyEdit(base, {
    type: "addOpening",
    wallFaceId: face,
    openingType: type,
    offsetMm,
    ...values,
  });
  return openingShape(plan, plan.openings[0]!)!;
};

describe("openingShape", () => {
  it("cuts through the whole Wall and draws the jambs across it", () => {
    const shape = shapeOf("wall-face-1", "door-90");
    expect(shape.cut).toEqual([
      { x: 1000, y: 0 },
      { x: 1900, y: 0 },
      { x: 1900, y: 200 },
      { x: 1000, y: 200 },
    ]);
    expect(shape.jambs).toHaveLength(2);
  });

  it("draws a door's leaf open at a right angle and a quarter arc from the free jamb", () => {
    // Left hinge seen from above the Wall (the face's side) is the jamb at x = 1900.
    const shape = shapeOf("wall-face-1", "door-90");
    expect(shape.leaf).toEqual([
      { x: 1900, y: 0 },
      { x: 1900, y: -900 },
    ]);
    expect(shape.arc).toMatchObject({ from: { x: 1000, y: 0 }, to: { x: 1900, y: -900 }, radius: 900 });
    expect(shape.glass).toBeNull();
  });

  it("mirrors with the right hinge, and swings toward the partner face when asked", () => {
    expect(shapeOf("wall-face-1", "door-90", { hinge: "right" }).leaf).toEqual([
      { x: 1000, y: 0 },
      { x: 1000, y: -900 },
    ]);
    // Swinging to the partner side, the leaf is drawn on the partner face (y = 200), opening downward.
    expect(shapeOf("wall-face-1", "door-90", { swing: "partner" }).leaf).toEqual([
      { x: 1900, y: 200 },
      { x: 1900, y: 1100 },
    ]);
  });

  it("draws a window with a glass line and an arc but no leaf", () => {
    const shape = shapeOf("wall-face-1", "window-120");
    expect(shape.glass).toEqual([
      { x: 1000, y: 100 },
      { x: 2200, y: 100 },
    ]);
    expect(shape.leaf).toBeNull();
    expect(shape.arc).not.toBeNull();
  });

  it("draws a Passage and fixed glazing with no leaf and no arc", () => {
    expect(shapeOf("wall-face-1", "passage")).toMatchObject({ leaf: null, arc: null });
    expect(shapeOf("wall-face-1", "fixed-glazing")).toMatchObject({ arc: null });
  });

  it("opens only the face on an unpaired stretch", () => {
    const shape = shapeOf("wall-face-3", "door-90", {}, 500);
    expect(shape.cut).toBeNull();
    expect(shape.jambs).toEqual([]);
    expect(shape.gap).toEqual([
      { x: 500, y: 4000 },
      { x: 1400, y: 4000 },
    ]);
  });
});
