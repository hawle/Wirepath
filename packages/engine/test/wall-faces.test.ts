import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  derive,
  EditError,
  type Plan,
  wallId,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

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
/** A horizontal face at `y` from `x0` to `x1`. */
const h = (y: number, x0: number, x1: number): Seg => [p(x0, y), p(x1, y)];
/** A vertical face at `x` from `y0` to `y1`. */
const v = (x: number, y0: number, y1: number): Seg => [p(x, y0), p(x, y1)];

const add = (plan: Plan, ...faces: Seg[]): Plan =>
  applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: faces.map(([a, b]) => ({ a, b })) });

/** The Walls as `faces thickness spans`, sorted, for compact assertions. */
const walls = (plan: Plan): string[] =>
  plan.walls
    .map(
      (w) =>
        `${w.faceIds.join("+")} ${w.thicknessMm} ${w.spans.map((s) => `${s.fromMm}-${s.toMm}`).join(" ")}`,
    )
    .sort();

const unpaired = (plan: Plan) => derive(plan).warnings.filter((w) => w.ruleId === "unpaired-wall-face");

describe("adding Wall faces", () => {
  it("adds every segment of a polyline as one face with the next IDs, in one edit", () => {
    const next = add(base, h(0, 0, 4000), v(4000, 0, 3000));

    expect(next.wallFaces).toEqual([
      { id: "wall-face-1", levelId: "level-1", a: p(0, 0), b: p(4000, 0) },
      { id: "wall-face-2", levelId: "level-1", a: p(4000, 0), b: p(4000, 3000) },
    ]);
    expect(next.counters["wall-face"]).toBe(2);
    expect(base.wallFaces).toEqual([]);
  });

  it("refuses a face on a Level that does not exist, a face of zero length, and positions off the mm grid", () => {
    const edit = (levelId: string, a: Pt, b: Pt) => () =>
      applyEdit(base, { type: "addWallFaces", levelId, faces: [{ a, b }] });
    expect(edit("level-9", p(0, 0), p(1, 0))).toThrow(new EditError("level level-9 does not exist"));
    expect(edit("level-1", p(5, 5), p(5, 5))).toThrow(EditError);
    expect(edit("level-1", p(0, 0), p(10.5, 0))).toThrow(EditError);
  });
});

describe("Wall pairing", () => {
  it("pairs two parallel faces 24 cm apart into one Wall over their overlap, 24 cm thick", () => {
    const next = add(base, h(0, 0, 4000), h(240, 1000, 5000));

    expect(walls(next)).toContain("wall-face-1+wall-face-2 240 1000-4000 0-3000");
    expect(next.walls.find((w) => w.faceIds.length === 2)).toMatchObject({
      id: wallId(["wall-face-1", "wall-face-2"]),
      heightMm: 2700,
      locked: true,
    });
  });

  it("pairs one long face with several faces along it, one Wall per stretch: a face in two Walls", () => {
    // The outer north face behind two rooms whose inner faces sit at different depths.
    const next = add(base, h(0, 0, 10000), h(300, 0, 5000), h(120, 5000, 10000));

    expect(walls(next)).toEqual([
      "wall-face-1+wall-face-2 300 0-5000 0-5000",
      "wall-face-1+wall-face-3 120 5000-10000 0-5000",
    ]);
    expect(unpaired(next)).toEqual([]);
  });

  it("lets the nearest candidate win where two overlap", () => {
    // wall-face-3 lies between 1 and 2 over the middle stretch: there 1 pairs with 3, not with 2.
    const next = add(base, h(0, 0, 6000), h(400, 0, 6000), h(150, 2000, 4000));

    expect(walls(next)).toEqual(
      [
        "wall-face-1+wall-face-2 400 0-2000 0-2000",
        "wall-face-1+wall-face-2 400 4000-6000 4000-6000",
        "wall-face-1+wall-face-3 150 2000-4000 0-2000",
        "wall-face-2 100 2000-4000",
      ].sort(),
    );
    // The pair 1+2 has two stretches, so its stretch tells the two Walls apart.
    expect(next.walls.map((w) => w.id)).toContain(
      wallId(["wall-face-1", "wall-face-2"], { fromMm: 4000, toMm: 6000 }),
    );
    expect(new Set(next.walls.map((w) => w.id)).size).toBe(next.walls.length);
  });

  it("pairs faces 5 to 70 cm apart, and not closer or further", () => {
    expect(walls(add(base, h(0, 0, 3000), h(50, 0, 3000)))).toEqual([
      "wall-face-1+wall-face-2 50 0-3000 0-3000",
    ]);
    expect(walls(add(base, h(0, 0, 3000), h(700, 0, 3000)))).toEqual([
      "wall-face-1+wall-face-2 700 0-3000 0-3000",
    ]);
    expect(walls(add(base, h(0, 0, 3000), h(40, 0, 3000)))).toEqual([
      "wall-face-1 100 0-3000",
      "wall-face-2 100 0-3000",
    ]);
    expect(walls(add(base, h(0, 0, 3000), h(710, 0, 3000)))).toEqual([
      "wall-face-1 100 0-3000",
      "wall-face-2 100 0-3000",
    ]);
  });

  it("pairs faces drawn in opposite directions, with the span measured from each face's own a", () => {
    const next = add(base, h(0, 0, 4000), [p(3000, 200), p(1000, 200)]);
    expect(walls(next)).toContain("wall-face-1+wall-face-2 200 1000-3000 0-2000");
  });

  it("does not pair faces on different Levels", () => {
    const twoLevels = applyEdit(base, {
      type: "addLevel",
      level: { name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 },
    });
    const next = applyEdit(add(twoLevels, h(0, 0, 3000)), {
      type: "addWallFaces",
      levelId: "level-2",
      faces: [{ a: p(0, 200), b: p(3000, 200) }],
    });
    expect(walls(next)).toEqual(["wall-face-1 100 0-3000", "wall-face-2 100 0-3000"]);
    expect(next.walls.find((w) => w.faceIds[0] === "wall-face-2")!.heightMm).toBe(2500);
  });
});

describe("corners and T-junctions", () => {
  it("raises no Warning for the corner stretches of an L-shaped corner", () => {
    // Outer faces along x = 0 and y = 0, inner faces 300 mm in: the outer faces' first 300 mm
    // pair with nothing, but lie inside the other Wall's band.
    const next = add(base, h(0, 0, 5000), v(0, 0, 4000), h(300, 300, 5000), v(300, 300, 4000));

    expect(walls(next)).toEqual([
      "wall-face-1+wall-face-3 300 300-5000 0-4700",
      "wall-face-2+wall-face-4 300 300-4000 0-3700",
    ]);
    expect(unpaired(next)).toEqual([]);
  });

  it("raises no Warning for a T-junction: the gap in a face where a partition meets it", () => {
    // An outer Wall 300 mm thick, its inner face traced in two parts either side of a 120 mm partition.
    const next = add(
      base,
      h(0, 0, 8000),
      h(300, 0, 4000),
      h(300, 4120, 8000),
      v(4000, 300, 3000),
      v(4120, 300, 3000),
    );

    expect(walls(next)).toContain("wall-face-4+wall-face-5 120 0-2700 0-2700");
    expect(unpaired(next).map((w) => w.objectIds[1])).toEqual([]);
  });

  it("raises no Warning for a partition face traced into the band of the Wall it meets", () => {
    const next = add(base, h(0, 0, 8000), h(300, 0, 8000), v(4000, 0, 3000), v(4120, 300, 3000));
    expect(unpaired(next)).toEqual([]);
  });

  it("raises no Warning for a face that starts in a 70 cm Wall's band by its far face", () => {
    // The partition's left face starts 650 mm from the Wall's first face, 50 mm before its partner does.
    const next = add(base, h(0, 0, 8000), h(700, 0, 8000), v(4000, 650, 3000), v(4120, 700, 3000));
    expect(walls(next)).toContain("wall-face-3+wall-face-4 120 50-2350 0-2300");
    expect(unpaired(next)).toEqual([]);
  });

  it("still warns for the part of a stretch that runs on past the other Wall's band", () => {
    // The vertical outer face runs 1000 mm past the end of everything: that part has no partner.
    const next = add(base, h(0, 0, 5000), v(0, -1000, 4000), h(300, 300, 5000), v(300, 300, 4000));
    expect(unpaired(next).map((w) => w.params)).toEqual([{ lengthMm: 1000 }]);
  });
});

describe("deleting Wall faces", () => {
  it("gives the stretch a deleted nearer face had won back to the face behind it", () => {
    const three = add(base, h(0, 0, 6000), h(400, 0, 6000), h(150, 2000, 4000));
    const next = applyEdit(three, { type: "deleteWallFaces", faceIds: ["wall-face-3"] });
    expect(walls(next)).toEqual(["wall-face-1+wall-face-2 400 0-6000 0-6000"]);
    expect(next.walls[0]!.id).toBe(wallId(["wall-face-1", "wall-face-2"]));
  });

  it("deletes the Openings on a face and drops it from the Eave faces", () => {
    const faces = add(base, h(0, 0, 4000), h(200, 0, 4000));
    const plan: Plan = {
      ...faces,
      levels: faces.levels.map((l) => ({
        ...l,
        roof: {
          kind: "gable",
          pitchDegrees: 30,
          kneeWallMm: 500,
          eaveWallFaceIds: ["wall-face-1", "wall-face-2"],
        },
      })),
      openings: [
        {
          id: "opening-1",
          wallFaceId: "wall-face-1",
          type: faces.catalog.openingTypes[0]!.id,
          kind: "door",
          offsetMm: 500,
          widthMm: 900,
          heightMm: 2100,
          sillMm: 0,
          hinge: "none",
        },
      ],
    };

    const next = applyEdit(plan, { type: "deleteWallFaces", faceIds: ["wall-face-1"] });

    expect(next.wallFaces.map((f) => f.id)).toEqual(["wall-face-2"]);
    expect(next.openings).toEqual([]);
    expect(next.levels[0]!.roof!.eaveWallFaceIds).toEqual(["wall-face-2"]);
    expect(walls(next)).toEqual(["wall-face-2 100 0-4000"]);
  });

  it("refuses to delete a face that does not exist", () => {
    expect(() => applyEdit(base, { type: "deleteWallFaces", faceIds: ["wall-face-7"] })).toThrow(
      new EditError("Wall face wall-face-7 does not exist"),
    );
  });
});

describe("the Locked rule", () => {
  it("re-pairs only around the changed faces: other Walls stay, the same objects, with their material", () => {
    const two = add(base, h(0, 0, 4000), h(200, 0, 4000), v(8000, 0, 4000), v(8240, 0, 4000));
    const brick = {
      ...two,
      walls: two.walls.map((w) => (w.faceIds.includes("wall-face-1") ? { ...w, material: "brick" } : w)),
    };

    const next = add(brick, v(8000, 5000, 6000));

    const kept = brick.walls.find((w) => w.faceIds.join() === "wall-face-1,wall-face-2")!;
    expect(next.walls).toContain(kept);
    expect(kept.material).toBe("brick");
    expect(next.walls.find((w) => w.faceIds.join() === "wall-face-3,wall-face-4")).toBe(
      brick.walls.find((w) => w.faceIds.join() === "wall-face-3,wall-face-4"),
    );
  });

  it("keeps the height and material of a re-paired Wall whose faces remain", () => {
    const two = add(base, h(0, 0, 4000), h(200, 0, 4000));
    const brick = { ...two, walls: two.walls.map((w) => ({ ...w, material: "brick", heightMm: 2400 })) };

    // A nearer face over part of the stretch shortens the Wall of 1 and 2.
    const next = add(brick, h(100, 3000, 4000));

    expect(next.walls.find((w) => w.id === wallId(["wall-face-1", "wall-face-2"]))).toMatchObject({
      spans: [
        { fromMm: 0, toMm: 3000 },
        { fromMm: 0, toMm: 3000 },
      ],
      material: "brick",
      heightMm: 2400,
    });
  });
});

describe("Warning: unpaired Wall face stretch", () => {
  it("fires for a face with no partner, clears when the partner is added, and returns when it is deleted", () => {
    const single = add(base, h(0, 0, 4000));
    expect(walls(single)).toEqual(["wall-face-1 100 0-4000"]);
    expect(unpaired(single)).toEqual([
      {
        ruleId: "unpaired-wall-face",
        severity: "warning",
        objectIds: [wallId(["wall-face-1"], { fromMm: 0, toMm: 4000 }), "wall-face-1"],
        params: { lengthMm: 4000 },
        message: "Unpaired Wall face stretch",
      },
    ]);

    const paired = add(single, h(200, 0, 4000));
    expect(walls(paired)).toEqual(["wall-face-1+wall-face-2 200 0-4000 0-4000"]);
    expect(unpaired(paired)).toEqual([]);

    const deleted = applyEdit(paired, { type: "deleteWallFaces", faceIds: ["wall-face-2"] });
    expect(walls(deleted)).toEqual(["wall-face-1 100 0-4000"]);
    expect(unpaired(deleted).map((w) => w.objectIds)).toEqual([
      [wallId(["wall-face-1"], { fromMm: 0, toMm: 4000 }), "wall-face-1"],
    ]);
  });

  it("gives each unpaired stretch of one face its own Wall and Warning", () => {
    const next = add(base, h(0, 0, 6000), h(240, 2000, 4000));
    expect(walls(next)).toEqual([
      "wall-face-1 100 0-2000",
      "wall-face-1 100 4000-6000",
      "wall-face-1+wall-face-2 240 2000-4000 0-2000",
    ]);
    const ids = unpaired(next).map((w) => w.objectIds[0]);
    expect(new Set(ids).size).toBe(2);
    expect(unpaired(next).map((w) => w.params)).toEqual([{ lengthMm: 2000 }, { lengthMm: 2000 }]);
  });
});

describe("addWallFaces refuseOnFaces", () => {
  const rect = [h(0, 0, 4000), v(4000, 0, 3000), h(3000, 4000, 0), v(0, 3000, 0)] as Seg[];
  const guarded = (plan: Plan, ...faces: Seg[]): Plan =>
    applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-1",
      refuseOnFaces: true,
      faces: faces.map(([a, b]) => ({ a, b })),
    });

  it("refuses faces lying on an existing face and changes nothing", () => {
    const room = add(base, ...rect);
    expect(() => guarded(room, ...rect)).toThrow(EditError);
    expect(() => guarded(add(base, v(0, 0, 5000)), ...rect)).toThrow(EditError);
    expect(() => guarded(add(base, h(3, 1000, 2000)), ...rect)).toThrow(EditError);
  });

  it("allows corner touches, crossings, parallel faces and empty space", () => {
    expect(guarded(add(base, v(0, 0, -5000)), ...rect).wallFaces).toHaveLength(5);
    expect(guarded(add(base, v(2000, -1000, 5000)), ...rect).wallFaces).toHaveLength(5);
    expect(guarded(add(base, h(100, 0, 4000)), ...rect).wallFaces).toHaveLength(5);
    expect(guarded(base, ...rect).wallFaces).toHaveLength(4);
  });

  it("is off by default", () => {
    expect(add(add(base, ...rect), ...rect).wallFaces).toHaveLength(8);
  });
});
