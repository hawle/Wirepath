import { describe, expect, it } from "vitest";
import { applyEdit, createMemoryFolder, createProject, derive, type Plan } from "../src/index.ts";

/**
 * One Level (ceiling 2700). A 5 m face (wall-face-1, y = 0) paired with a 3 m partner
 * (wall-face-2, y = 200, running back from x = 3000 to 0): the Wall is paired along 0..3000 of
 * face 1 and unpaired from 3000 to 5000. A lone face (wall-face-3, y = 4000).
 */
const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
const base: Plan = applyEdit(
  applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  }),
  {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 5000, y: 0 } },
      { a: { x: 3000, y: 200 }, b: { x: 0, y: 200 } },
      { a: { x: 0, y: 4000 }, b: { x: 3000, y: 4000 } },
    ],
  },
);

const add = (plan: Plan, wallFaceId: string, type: string, offsetMm: number, values: object = {}) =>
  applyEdit(plan, { type: "addOpening", wallFaceId, openingType: type, offsetMm, ...values });
const raised = (plan: Plan, ruleId: string) => derive(plan).warnings.filter((w) => w.ruleId === ruleId);

describe("Warning: Opening straddles two Walls", () => {
  it("is raised for an Opening across the end of the paired stretch, naming it and both Walls", () => {
    const plan = add(base, "wall-face-1", "door-90", 2700);
    const warnings = raised(plan, "opening-straddles-walls");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ severity: "warning", message: "Opening straddles two Walls" });
    expect(warnings[0]!.objectIds[0]).toBe("opening-1");
    const walls = plan.walls.filter((w) => w.faceIds.includes("wall-face-1")).map((w) => w.id);
    expect(walls).toHaveLength(2);
    expect(warnings[0]!.objectIds.slice(1)).toEqual(walls);
  });

  it("is not raised for an Opening inside one Wall or one that only touches the next", () => {
    expect(raised(add(base, "wall-face-1", "door-90", 1000), "opening-straddles-walls")).toEqual([]);
    expect(raised(add(base, "wall-face-1", "door-90", 2100), "opening-straddles-walls")).toEqual([]);
    expect(raised(add(base, "wall-face-1", "door-90", 3000), "opening-straddles-walls")).toEqual([]);
    expect(raised(add(base, "wall-face-3", "door-90", 1000), "opening-straddles-walls")).toEqual([]);
  });

  it("clears when the Opening moves into one Wall", () => {
    const plan = add(base, "wall-face-1", "door-90", 2700);
    const moved = applyEdit(plan, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: { offsetMm: 1000 },
    });
    expect(raised(moved, "opening-straddles-walls")).toEqual([]);
  });
});

describe("Warning: Openings overlap", () => {
  // Placing refuses an overlapping Opening, so an overlap comes from an edit of a face (moved,
  // newly paired) after both were placed. Here: a door on the lone face, a partner face drawn
  // 200 mm away that pairs with it, and a door on the partner clear of the first, then carried onto
  // the same stretch the way a face move would (written straight into the Plan).
  const overlapping = () => {
    const paired = applyEdit(add(base, "wall-face-3", "door-90", 1000), {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: { x: 3000, y: 4200 }, b: { x: 0, y: 4200 } }],
    });
    const clear = add(paired, "wall-face-4", "door-90", 0);
    const [door, other] = clear.openings;
    // Face 4 runs back from x = 3000, so offset 1100 covers x 1900..1000: the first door's stretch.
    return { ...clear, openings: [door!, { ...other!, offsetMm: 1100 }] };
  };

  it("is raised when two Openings cut the same stretch of a Wall", () => {
    const warnings = raised(overlapping(), "openings-overlap");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ severity: "warning", message: "Openings overlap" });
    expect([...warnings[0]!.objectIds].sort()).toEqual(["opening-1", "opening-2"]);
  });

  it("is not raised when two Openings only touch at a jamb", () => {
    const plan = add(add(base, "wall-face-3", "door-90", 1000), "wall-face-3", "door-90", 1900);
    expect(raised(plan, "openings-overlap")).toEqual([]);
  });

  it("clears when one of them is deleted or moved clear", () => {
    const plan = overlapping();
    expect(raised(plan, "openings-overlap")).toHaveLength(1);
    const deleted = applyEdit(plan, { type: "deleteOpenings", openingIds: ["opening-2"] });
    expect(raised(deleted, "openings-overlap")).toEqual([]);
    const moved = applyEdit(plan, {
      type: "updateOpening",
      openingId: "opening-2",
      changes: { offsetMm: 100 },
    });
    expect(raised(moved, "openings-overlap")).toEqual([]);
  });
});

describe("Warning: Opening taller than the room", () => {
  it("is raised when sill plus height passes the Level's ceiling height, with the Opening as its object", () => {
    const plan = add(base, "wall-face-1", "window-120", 500, { heightMm: 1900 });
    const warnings = raised(plan, "opening-taller-than-room");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      severity: "warning",
      objectIds: ["opening-1"],
      params: { topMm: 2800, ceilingMm: 2700 },
      message: "Opening taller than the room",
    });
  });

  it("is not raised when the top is at or under the ceiling", () => {
    const exact = add(base, "wall-face-1", "door-90", 500, { heightMm: 2700 });
    expect(raised(exact, "opening-taller-than-room")).toEqual([]);
    expect(raised(add(base, "wall-face-1", "window-120", 500), "opening-taller-than-room")).toEqual([]);
  });

  it("clears when the Level's ceiling is raised or the Opening shortened", () => {
    const plan = add(base, "wall-face-1", "door-90", 500, { heightMm: 2900 });
    expect(raised(plan, "opening-taller-than-room")).toHaveLength(1);
    const higher = applyEdit(plan, {
      type: "updateLevel",
      levelId: "level-1",
      changes: { ceilingHeightMm: 3000 },
    });
    expect(raised(higher, "opening-taller-than-room")).toEqual([]);
    const shorter = applyEdit(plan, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: { heightMm: 2100 },
    });
    expect(raised(shorter, "opening-taller-than-room")).toEqual([]);
  });
});
