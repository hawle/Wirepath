import { describe, expect, it } from "vitest";
import {
  EditError,
  applyEdit,
  createMemoryFolder,
  createProjectFromSample,
  floorThicknesses,
  headroomAt,
  type Plan,
} from "../src/index.ts";

/** Ground (0), Middle (2700) and Top (5400), all with 2500 ceilings: 200 floors, 250 attic floor. */
async function threeLevels(): Promise<Plan> {
  let plan = (await createProjectFromSample(createMemoryFolder())).plan;
  const ground = plan.levels[0]!;
  plan = { ...plan, levels: [{ ...ground, elevationMm: 0, ceilingHeightMm: 2500 }] };
  for (const [name, elevationMm] of [
    ["Middle", 2700],
    ["Top", 5400],
  ] as const) {
    plan = applyEdit(plan, { type: "addLevel", level: { name, elevationMm, ceilingHeightMm: 2500 } });
  }
  const top = plan.levels.find((l) => l.name === "Top")!;
  return {
    ...plan,
    levels: plan.levels.map((l) =>
      l === top ? { ...l, roof: { kind: "flat", pitchDegrees: 0, kneeWallMm: 900, eaveWallFaceIds: [] } } : l,
    ),
  };
}

const id = (plan: Plan, name: string) => plan.levels.find((l) => l.name === name)!.id;
const thick = (plan: Plan, name: string) => floorThicknesses(plan, id(plan, name));
const elevation = (plan: Plan, name: string) => plan.levels.find((l) => l.name === name)!.elevationMm;

describe("Floor thickness", () => {
  it("is derived from elevations and ceiling heights", async () => {
    const plan = await threeLevels();
    expect(thick(plan, "Middle")).toEqual({ floorMm: 200, atticFloorMm: null });
    expect(thick(plan, "Top")).toEqual({ floorMm: 200, atticFloorMm: 250 });
    expect(floorThicknesses(plan, plan.levels[0]!.id).floorMm).toBeNull();
  });

  it("moves the Level and every Level above, leaving other thicknesses alone", async () => {
    const plan = await threeLevels();
    const next = applyEdit(plan, {
      type: "setFloorThickness",
      levelId: id(plan, "Middle"),
      thicknessMm: 250,
    });
    expect(elevation(next, "Middle")).toBe(2750);
    expect(elevation(next, "Top")).toBe(5450);
    expect(next.levels[0]).toBe(plan.levels[0]);
    expect(thick(next, "Middle").floorMm).toBe(250);
    expect(thick(next, "Top")).toEqual({ floorMm: 200, atticFloorMm: 250 });
  });

  it("allows zero and negative thickness; refuses the ground Level, fractions and unknown Levels", async () => {
    const plan = await threeLevels();
    const levelId = id(plan, "Middle");
    const negative = applyEdit(plan, { type: "setFloorThickness", levelId, thicknessMm: -100 });
    expect(thick(negative, "Middle").floorMm).toBe(-100);
    const bad = (levelId: string, thicknessMm: number) => () =>
      applyEdit(plan, { type: "setFloorThickness", levelId, thicknessMm });
    expect(bad(plan.levels[0]!.id, 100)).toThrow(EditError);
    expect(bad(levelId, 1.5)).toThrow(EditError);
    expect(bad("level-99", 1)).toThrow(EditError);
  });

  it("sets the Attic floor thickness by moving the cable plane", async () => {
    const plan = await threeLevels();
    const top = id(plan, "Top");
    const next = applyEdit(plan, { type: "setAtticFloorThickness", levelId: top, thicknessMm: 400 });
    expect(next.levels.find((l) => l.id === top)!.atticCablePlaneMm).toBe(2900);
    expect(thick(next, "Top").atticFloorMm).toBe(400);
    const bad = (levelId: string, thicknessMm: number) => () =>
      applyEdit(plan, { type: "setAtticFloorThickness", levelId, thicknessMm });
    expect(bad(id(plan, "Middle"), 400)).toThrow(EditError);
    expect(bad(top, -2500)).toThrow(EditError);
  });

  it("moves only the target and the Levels above it when two Levels share an elevation", async () => {
    const base = await threeLevels();
    const plan = applyEdit(base, {
      type: "addLevel",
      level: { name: "Twin", elevationMm: 2700, ceilingHeightMm: 2500 },
    });
    // Middle and Twin share 2700, Middle first; Twin is the one above Middle in the order.
    const next = applyEdit(plan, { type: "setFloorThickness", levelId: id(plan, "Twin"), thicknessMm: 300 });
    expect(next.levels[0]!.elevationMm).toBe(plan.levels[0]!.elevationMm);
    expect(elevation(next, "Middle")).toBe(2700);
    expect(elevation(next, "Twin")).toBe(2700 + (300 - (2700 - (2700 + 2500))));
    expect(elevation(next, "Top")).toBe(elevation(plan, "Top") + (elevation(next, "Twin") - 2700));
  });

  it("is atomic in a batch, so one undo step", async () => {
    const plan = await threeLevels();
    const edits = [
      { type: "setFloorThickness", levelId: id(plan, "Middle"), thicknessMm: 300 },
      { type: "setFloorThickness", levelId: "level-99", thicknessMm: 1 },
    ] as const;
    expect(() => applyEdit(plan, { type: "batch", edits: [...edits] })).toThrow(EditError);
  });
});

describe("headroomAt after the Attic floor thickness changes", () => {
  it("follows the cable plane (the roof is measured from it)", async () => {
    const plan = await threeLevels();
    const top = id(plan, "Top");
    const next = applyEdit(plan, { type: "setAtticFloorThickness", levelId: top, thicknessMm: 400 });
    // Headroom is clear height above the plane, so a flat roof's Knee wall height is unchanged.
    expect(headroomAt(next, top, { x: 0, y: 0 })).toBe(900);
  });
});
