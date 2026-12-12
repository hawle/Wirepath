import { describe, expect, it } from "vitest";
import {
  applyEdit,
  clampOpenings,
  createMemoryFolder,
  createProject,
  EditError,
  heightClearOfOpenings,
  openingPlacement,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

/**
 * A frozen plan with one Level and a 5 m wall: face wall-face-1 (y = 0) paired with
 * wall-face-2 (y = 200, running the other way), plus a lone 3 m face wall-face-3 (y = 4000).
 */
const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
const base: Plan = deepFreeze(
  applyEdit(
    applyEdit(empty, {
      type: "addLevel",
      level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
    }),
    {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [
        { a: { x: 0, y: 0 }, b: { x: 5000, y: 0 } },
        { a: { x: 5000, y: 200 }, b: { x: 0, y: 200 } },
        { a: { x: 0, y: 4000 }, b: { x: 3000, y: 4000 } },
      ],
    },
  ),
);

const add = (plan: Plan, wallFaceId: string, type: string, offsetMm: number, values: object = {}) =>
  applyEdit(plan, { type: "addOpening", wallFaceId, openingType: type, offsetMm, ...values });

describe("adding an Opening", () => {
  it("takes the catalog type's values, with the next ID, on the face it was placed on", () => {
    const plan = add(base, "wall-face-1", "door-90", 1000);
    expect(plan.openings).toEqual([
      {
        id: "opening-1",
        wallFaceId: "wall-face-1",
        type: "door-90",
        kind: "door",
        offsetMm: 1000,
        widthMm: 900,
        heightMm: 2100,
        sillMm: 0,
        hinge: "left",
        swing: "face",
      },
    ]);
    expect(plan.walls).toBe(base.walls);
  });

  it("takes a custom width, and values given for height, sill, hinge and swing", () => {
    const plan = add(base, "wall-face-1", "window-120", 500, {
      widthMm: 1500,
      heightMm: 1000,
      sillMm: 1000,
      hinge: "right",
      swing: "partner",
    });
    expect(plan.openings[0]).toMatchObject({
      kind: "window",
      widthMm: 1500,
      heightMm: 1000,
      sillMm: 1000,
      hinge: "right",
      swing: "partner",
    });
  });

  it("gives a Passage and fixed glazing no hinge and no swing", () => {
    const plan = add(add(base, "wall-face-1", "passage", 0), "wall-face-1", "fixed-glazing", 2000);
    expect(plan.openings.map((o) => [o.hinge, "swing" in o])).toEqual([
      ["none", false],
      ["none", false],
    ]);
  });

  it("refuses one that runs past either end of the face, a missing face or type, and half millimetres", () => {
    expect(() => add(base, "wall-face-1", "door-90", 4200)).toThrow(EditError);
    expect(() => add(base, "wall-face-1", "door-90", -10)).toThrow(EditError);
    expect(() => add(base, "wall-face-9", "door-90", 0)).toThrow(EditError);
    expect(() => add(base, "wall-face-1", "door-9", 0)).toThrow(EditError);
    expect(() => add(base, "wall-face-1", "door-90", 0, { widthMm: 900.5 })).toThrow(EditError);
    expect(() => add(base, "wall-face-1", "door-90", 0, { widthMm: 0 })).toThrow(EditError);
  });

  it("refuses an overlapping Opening, but allows two that share a jamb", () => {
    const first = add(base, "wall-face-1", "door-90", 1000);
    expect(() => add(first, "wall-face-1", "door-80", 1500)).toThrow(/overlap opening-1/);
    expect(() => add(first, "wall-face-1", "door-80", 300)).toThrow(EditError);
    const touching = add(add(first, "wall-face-1", "door-80", 1900), "wall-face-1", "door-80", 200);
    expect(touching.openings).toHaveLength(3);
  });

  it("refuses an Opening that overlaps one on the partner face of the same Wall", () => {
    const first = add(base, "wall-face-1", "door-90", 1000);
    // wall-face-2 runs the other way: x = 1000..1900 on face 1 is 3100..4000 along face 2.
    expect(() => add(first, "wall-face-2", "door-90", 3500)).toThrow(/overlap opening-1/);
    expect(add(first, "wall-face-2", "door-90", 100).openings).toHaveLength(2);
  });
});

describe("editing and deleting Openings", () => {
  const withDoor = add(base, "wall-face-1", "door-90", 1000);

  it("slides and resizes an Opening, and sets height, sill, hinge and swing", () => {
    const plan = applyEdit(withDoor, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: {
        offsetMm: 2000,
        widthMm: 1000,
        heightMm: 2000,
        sillMm: 50,
        hinge: "right",
        swing: "partner",
      },
    });
    expect(plan.openings[0]).toMatchObject({
      offsetMm: 2000,
      widthMm: 1000,
      heightMm: 2000,
      sillMm: 50,
      hinge: "right",
      swing: "partner",
    });
  });

  it("drops the swing when the hinge goes to none and gives one back with a hinge", () => {
    const none = applyEdit(withDoor, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: { hinge: "none" },
    });
    expect(none.openings[0]).not.toHaveProperty("swing");
    const hinged = applyEdit(none, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: { hinge: "left" },
    });
    expect(hinged.openings[0]).toMatchObject({ hinge: "left", swing: "face" });
  });

  it("re-attaches to another face and resets the swing to the catalog default", () => {
    const flipped = applyEdit(withDoor, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: { swing: "partner" },
    });
    const moved = applyEdit(flipped, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: { wallFaceId: "wall-face-3", offsetMm: 100 },
    });
    expect(moved.openings[0]).toMatchObject({ wallFaceId: "wall-face-3", offsetMm: 100, swing: "face" });
  });

  it("refuses edits that overlap, leave the face, or name a missing Opening", () => {
    const two = add(withDoor, "wall-face-1", "door-80", 3000);
    const slide = (offsetMm: number) =>
      applyEdit(two, { type: "updateOpening", openingId: "opening-2", changes: { offsetMm } });
    expect(() => slide(1500)).toThrow(EditError);
    expect(slide(1900).openings[1]!.offsetMm).toBe(1900);
    expect(() => slide(4500)).toThrow(EditError);
    expect(() =>
      applyEdit(two, { type: "updateOpening", openingId: "opening-9", changes: { offsetMm: 0 } }),
    ).toThrow(EditError);
  });

  it("does not count the Opening itself as an overlap when it is resized in place", () => {
    const plan = applyEdit(withDoor, {
      type: "updateOpening",
      openingId: "opening-1",
      changes: { widthMm: 1200 },
    });
    expect(plan.openings[0]!.widthMm).toBe(1200);
  });

  it("deletes Openings, and refuses ones that do not exist", () => {
    const two = add(withDoor, "wall-face-1", "door-80", 3000);
    expect(
      applyEdit(two, { type: "deleteOpenings", openingIds: ["opening-1"] }).openings.map((o) => o.id),
    ).toEqual(["opening-2"]);
    expect(() => applyEdit(two, { type: "deleteOpenings", openingIds: ["opening-7"] })).toThrow(EditError);
    expect(() => applyEdit(two, { type: "deleteOpenings", openingIds: [] })).toThrow(EditError);
  });

  it("is deleted with its face", () => {
    const plan = applyEdit(withDoor, { type: "deleteWallFaces", faceIds: ["wall-face-1"] });
    expect(plan.openings).toEqual([]);
  });
});

describe("where an Opening is", () => {
  const withDoor = add(base, "wall-face-1", "door-90", 1000);
  const door = () => withDoor.openings[0]!;

  it("is cut through the whole Wall: the partner face gets the same stretch, straight across", () => {
    const placement = openingPlacement(withDoor, door())!;
    expect(placement.own).toEqual({ start: { x: 1000, y: 0 }, end: { x: 1900, y: 0 } });
    expect(placement.partner).toEqual({
      faceId: "wall-face-2",
      start: { x: 1000, y: 200 },
      end: { x: 1900, y: 200 },
    });
  });

  it("is on its own face only where the Wall has no partner", () => {
    const lone = add(base, "wall-face-3", "door-90", 500);
    expect(openingPlacement(lone, lone.openings[0]!)!.partner).toBeNull();
  });

  it("follows its face: the face moved, the Opening keeps its offset from the face's start", () => {
    // What the move edits of the Wall face tickets do to a face: the same face, other ends.
    const moved: Plan = {
      ...withDoor,
      wallFaces: withDoor.wallFaces.map((f) =>
        f.id === "wall-face-1" ? { ...f, a: { x: 0, y: 700 }, b: { x: 5000, y: 700 } } : f,
      ),
    };
    const placement = openingPlacement(moved, moved.openings[0]!)!;
    expect(placement.own).toEqual({ start: { x: 1000, y: 700 }, end: { x: 1900, y: 700 } });
    expect(moved.openings[0]).toBe(withDoor.openings[0]);
  });
});

describe("clamping Openings when their face shortens", () => {
  const withDoor = add(base, "wall-face-1", "door-90", 4000);
  const shortened = (length: number): Plan => ({
    ...withDoor,
    wallFaces: withDoor.wallFaces.map((f) => (f.id === "wall-face-1" ? { ...f, b: { x: length, y: 0 } } : f)),
  });

  it("pulls an Opening that ran past the new end back to the end", () => {
    const clamped = clampOpenings(shortened(4500), ["wall-face-1"]);
    expect(clamped.openings[0]).toMatchObject({ offsetMm: 3600, widthMm: 900 });
  });

  it("narrows an Opening wider than the face, and leaves the Plan alone when nothing needs it", () => {
    expect(clampOpenings(shortened(600), ["wall-face-1"]).openings[0]).toMatchObject({
      offsetMm: 0,
      widthMm: 600,
    });
    const fine = shortened(4950);
    expect(clampOpenings(fine, ["wall-face-1"])).toBe(fine);
    expect(clampOpenings(shortened(600), ["wall-face-3"]).openings[0]!.offsetMm).toBe(4000);
  });
});

describe("a wall device over an Opening", () => {
  it("goes 200 mm above the head, below a window's sill when the head is near the ceiling, else nowhere", () => {
    // A 900 mm door 2100 mm high from 1000 mm along wall-face-1 (ceiling 2700 mm).
    const door = add(base, "wall-face-1", "door-90", 1000);
    expect(heightClearOfOpenings(door, "wall-face-1", 1450, 2000)).toBe(2300);
    expect(heightClearOfOpenings(door, "wall-face-1", 3000, 2000)).toBe(2000);
    // A window from 900 mm, 1700 mm high: its 2600 mm head leaves no room above, so below the sill.
    const tall = add(base, "wall-face-1", "window-120", 1000, { heightMm: 1700 });
    expect(heightClearOfOpenings(tall, "wall-face-1", 1600, 1050)).toBe(700);
    // A full-height glazing from 50 mm to 2650 mm: neither fits.
    const full = add(base, "wall-face-1", "window-120", 1000, { sillMm: 50, heightMm: 2600 });
    expect(heightClearOfOpenings(full, "wall-face-1", 1600, 1050)).toBeNull();
  });
});
