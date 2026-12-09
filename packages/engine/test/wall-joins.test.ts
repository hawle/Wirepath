import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  derive,
  inBuilding,
  partnerEnds,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Closing joints between Walls drawn as separate strokes (#249): what the `joinWalls` edit does
 * after the Wall face tool adds a pair, or after a corner drag.
 */

type Pt = { x: number; y: number };
const p = (x: number, y: number): Pt => ({ x, y });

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

/** Add faces as they are, with no join. */
const faces = (plan: Plan, ...list: [Pt, Pt][]): Plan =>
  deepFreeze(
    applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: list.map(([a, b]) => ({ a, b })) }),
  );

const join = (plan: Plan, ...at: Pt[]): Plan =>
  deepFreeze(applyEdit(plan, { type: "joinWalls", levelId: "level-1", at }));

/** A Wall pair as the tool draws one in a new stroke: the face, its partner, then the joins at both ends. */
const pair = (plan: Plan, a: Pt, b: Pt, side: 1 | -1, thicknessMm: number): Plan => {
  const partner = partnerEnds({ a, b }, side, thicknessMm);
  return join(faces(plan, [a, b], [partner.a, partner.b]), a, b);
};

/** Every face as `id a.x,a.y b.x,b.y`, for compact assertions. */
const faceList = (plan: Plan): string[] =>
  plan.wallFaces.map((f) => `${f.id} ${f.a.x},${f.a.y} ${f.b.x},${f.b.y}`);

const warnings = (plan: Plan) => derive(plan).warnings.map((w) => w.message);

describe("joinWalls", () => {
  it("closes every corner of a rectangle drawn as four separate Wall pairs", () => {
    // Inner faces clockwise on screen (y down), partners 300 mm outside.
    let plan = pair(base, p(0, 0), p(0, 3000), 1, 300);
    plan = pair(plan, p(0, 3000), p(3000, 3000), 1, 300);
    plan = pair(plan, p(3000, 3000), p(3000, 0), 1, 300);
    plan = pair(plan, p(3000, 0), p(0, 0), 1, 300);

    expect(faceList(plan)).toEqual([
      "wall-face-1 0,0 0,3000",
      "wall-face-2 -300,-300 -300,3300",
      "wall-face-3 0,3000 3000,3000",
      "wall-face-4 -300,3300 3300,3300",
      "wall-face-5 3000,3000 3000,0",
      "wall-face-6 3300,3300 3300,-300",
      "wall-face-7 3000,0 0,0",
      "wall-face-8 3300,-300 -300,-300",
    ]);
    expect(plan.walls).toHaveLength(4);
    // The corner squares are in the building now.
    for (const corner of [p(-150, -150), p(3150, -150), p(3150, 3150), p(-150, 3150)]) {
      expect(inBuilding(plan, "level-1", corner)).toBe(true);
    }
    const room = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: p(1500, 1500), name: "Room" });
    const attic = applyEdit(room, {
      type: "addAtticArea",
      levelId: "level-1",
      kind: "trunk",
      polygon: [p(-300, -300), p(3300, -300), p(3300, 3300), p(-300, 3300)],
    });
    expect(warnings(attic)).not.toContain("Attic area outside the building");
    expect(warnings(attic).filter((m) => /thickness/i.test(m))).toEqual([]);
  });

  it("makes a corner of a Wall started on another Wall's face near its end", () => {
    // The left wall's inner face runs on to 9583; the bottom wall starts on it at 9047, its
    // partner at 9602 (a 555 mm wall): 19 mm short, the outer corner 500 mm open.
    const left = faces(base, [p(-523, -627), p(-523, 9583)], [p(-23, -627), p(-23, 9583)]);
    const drawn = faces(left, [p(-23, 9047), p(5000, 9047)], [p(-23, 9602), p(5000, 9602)]);
    expect(faceList(join(drawn, p(-23, 9047)))).toEqual([
      "wall-face-1 -523,-627 -523,9602",
      "wall-face-2 -23,-627 -23,9047",
      "wall-face-3 -23,9047 5000,9047",
      "wall-face-4 -523,9602 5000,9602",
    ]);
  });

  it("leaves a T-junction's other Wall as it is", () => {
    const outer = faces(base, [p(0, 0), p(8000, 0)], [p(0, -300), p(8000, -300)]);
    const inner = faces(outer, [p(4000, 0), p(4000, 3000)], [p(4120, 0), p(4120, 3000)]);
    expect(join(inner, p(4000, 0))).toBe(inner);
  });

  it("ends a T-junction's Wall on the other Wall's near face", () => {
    const outer = faces(base, [p(0, 0), p(8000, 0)], [p(0, -300), p(8000, -300)]);
    // Drawn slanted onto the face: the partner ends 60 mm short of it.
    const inner = faces(outer, [p(4000, 0), p(4600, 3000)], [p(4118, -24), p(4718, 2976)]);
    const joined = join(inner, p(4000, 0));
    expect(faceList(joined).slice(2)).toEqual([
      "wall-face-3 4000,0 4600,3000",
      "wall-face-4 4123,0 4718,2976",
    ]);
  });

  it("closes a thickness step with a face across it", () => {
    // A 580 mm wall carries on as a 481 mm one; their lower faces are one line (y 4459).
    const thick = faces(base, [p(6904, 3879), p(4437, 3879)], [p(6904, 4459), p(4437, 4459)]);
    const thin = faces(thick, [p(4437, 4459), p(-23, 4459)], [p(4437, 3978), p(-23, 3978)]);
    const joined = join(thin, p(4437, 4459), p(-23, 4459));
    expect(faceList(joined)).toEqual([...faceList(thin), "wall-face-5 4437,3879 4437,3978"]);
    expect(warnings(joined).filter((m) => /thickness/i.test(m))).toEqual([]);
  });

  it("closes a thickness step where a third Wall meets one corner of the thicker Wall's end", () => {
    // The user's plan: a Wall comes down onto the 580 mm one, flush with its end (x 4437).
    const thick = faces(
      base,
      [p(4937, 2801), p(4937, 3879)],
      [p(4437, 2801), p(4437, 3879)],
      [p(6904, 3879), p(4437, 3879)],
      [p(6904, 4459), p(4437, 4459)],
    );
    const thin = faces(thick, [p(4437, 4459), p(-23, 4459)], [p(4420, 3978), p(-23, 3978)]);
    const joined = join(thin, p(4420, 3978));
    expect(faceList(joined)).toEqual([
      ...faceList(thin).map((f) => (f.startsWith("wall-face-6 ") ? "wall-face-6 4437,3978 -23,3978" : f)),
      "wall-face-7 4437,3978 4437,3879",
    ]);
  });

  it("closes an open corner when a loose end is dragged at the other Wall", () => {
    // The bottom-left corner of a house drawn in two strokes, then the left wall's inner end dragged a little.
    const left = faces(base, [p(-523, -627), p(-523, 9583)], [p(-23, -627), p(-23, 9583)]);
    const open = faces(left, [p(-23, 9047), p(5000, 9047)], [p(-23, 9602), p(5000, 9602)]);
    const dragged = applyEdit(open, {
      type: "batch",
      edits: [
        { type: "movePoint", levelId: "level-1", from: p(-23, 9583), to: p(-23, 9560) },
        { type: "joinWalls", levelId: "level-1", at: [p(-23, 9560)] },
      ],
    });
    expect(faceList(dragged)).toEqual([
      "wall-face-1 -523,-627 -523,9602",
      "wall-face-2 -23,-627 -23,9047",
      "wall-face-3 -23,9047 5000,9047",
      "wall-face-4 -523,9602 5000,9602",
    ]);
  });

  it("leaves no sliver of unpaired face at the corner of a slightly slanted Wall", () => {
    // The right Wall leans 14 mm over 4.5 m; the bottom Wall's outer end is dragged back a little.
    const right = faces(base, [p(18229, 4520), p(18243, 9047)], [p(17699, 4522), p(17713, 9049)]);
    const bottom = faces(right, [p(0, 9047), p(18243, 9047)], [p(0, 9602), p(18243, 9602)]);
    const dragged = applyEdit(bottom, {
      type: "batch",
      edits: [
        { type: "movePoint", levelId: "level-1", from: p(18243, 9602), to: p(18200, 9602) },
        { type: "joinWalls", levelId: "level-1", at: [p(18200, 9602)] },
      ],
    });
    expect(dragged.wallFaces.find((f) => f.id === "wall-face-1")!.b.y).toBe(9602);
    expect(warnings(dragged)).not.toContain("Unpaired Wall face stretch");
  });

  it("keeps an Opening where it was when its face gets longer at its start", () => {
    const left = faces(base, [p(0, 0), p(0, 3000)], [p(-300, 0), p(-300, 3000)]);
    const bottom = faces(left, [p(0, 3000), p(5000, 3000)], [p(0, 3300), p(5000, 3300)]);
    const typeId = bottom.catalog.openingTypes[0]!.id;
    const withDoor = applyEdit(bottom, {
      type: "addOpening",
      wallFaceId: "wall-face-4",
      openingType: typeId,
      offsetMm: 2000,
    });
    const joined = join(withDoor, p(0, 3000));
    const face = joined.wallFaces.find((f) => f.id === "wall-face-4")!;
    expect(face.a).toEqual(p(-300, 3300));
    // 2000 mm from the old start (x 0) is 2300 mm from the new one (x -300).
    expect(joined.openings[0]!.offsetMm).toBe(2300);
  });

  it("ends a Wall on the face of a corner it meets, leaving the corner as it is", () => {
    // fp-02's hall: a Wall from the west turns south at (0,0) / (90,-90). One Wall then comes down
    // from the north onto the corner, and one in from the east.
    const corner = faces(
      base,
      [p(-1000, 0), p(0, 0)],
      [p(-910, -90), p(90, -90)],
      [p(0, 0), p(0, 1000)],
      [p(90, -90), p(90, 1090)],
    );
    // Nothing moves: each new Wall ends on the corner's faces as drawn.
    const north = faces(corner, [p(0, -90), p(0, -700)], [p(90, -90), p(90, -700)]);
    expect(join(north, p(0, -90), p(0, -700))).toBe(north);
    const east = faces(north, [p(1000, 0), p(90, 0)], [p(1000, -90), p(90, -90)]);
    expect(join(east, p(1000, 0), p(90, 0))).toBe(east);
  });

  it("moves no face of a Wall that ends far from the joint", () => {
    // Two faces 600 mm apart overlap by 90 mm: a Wall to pairing, but only one face ends at the
    // Wall across the east end; the other ends 2 m short of it.
    const plan = faces(
      base,
      [p(-2000, 0), p(0, 0)],
      [p(-90, -600), p(2000, -600)],
      [p(2000, -2000), p(2000, 2000)],
      [p(2240, -2000), p(2240, 2000)],
    );
    expect(plan.walls.some((w) => w.faceIds.length === 2 && w.faceIds.includes("wall-face-1"))).toBe(true);
    expect(join(plan, p(2000, -600))).toBe(plan);
  });

  it("leaves the Plan as it is where nothing is to close", () => {
    const one = faces(base, [p(0, 0), p(3000, 0)], [p(0, 300), p(3000, 300)]);
    expect(join(one, p(0, 0), p(3000, 0), p(9000, 9000))).toBe(one);
  });
});
