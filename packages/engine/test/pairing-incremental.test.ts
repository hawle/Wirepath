import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  derive,
  EditError,
  type Edit,
  type Plan,
} from "../src/index.ts";
import { pairWalls } from "../src/pairing.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Edits re-pair the Walls only around the faces they change (#101). Whatever an edit leaves
 * alone, the Walls must come out as if every Wall of the Plan were paired again from nothing:
 * the same Walls, IDs and spans, and so the same unpaired Warnings. This runs random sequences
 * of face edits, and drags (many previews from one Plan, then the commit), on a generated plan
 * and checks that after every step.
 */

type Pt = { x: number; y: number };
type Seg = { a: Pt; b: Pt };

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

/** A seeded random number generator (mulberry32), so a failing sequence can be run again. */
function random(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
  return { next, int, pick };
}
type Random = ReturnType<typeof random>;

/** Rooms in a row and a row below, sharing Walls of random thickness, with T-junctions between them. */
function generatedFaces(r: Random): Seg[] {
  const faces: Seg[] = [];
  const box = (x0: number, y0: number, x1: number, y1: number) =>
    faces.push(
      { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
      { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
      { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
      { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
    );
  const outer = 300;
  const xs = [0];
  for (let i = 0; i < 4; i++) xs.push(xs.at(-1)! + r.int(2500, 4500));
  const ys = [0, r.int(3000, 4500), r.int(7000, 9000)];
  // The outer Wall: two boxes `outer` apart.
  box(-outer, -outer, xs.at(-1)! + outer, ys.at(-1)! + outer);
  box(0, 0, xs.at(-1)!, ys.at(-1)!);
  // The rooms' inner faces, each partition a random thickness (some only half traced).
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < ys.length; j++) {
      const t = r.int(60, 250);
      const x0 = xs[i]! + (i === 0 ? 0 : t / 2);
      const x1 = xs[i + 1]! - (i + 1 === xs.length - 1 ? 0 : t / 2);
      const y0 = ys[j]! + (j === 0 ? 0 : t / 2);
      const y1 = ys[j + 1]! - (j + 1 === ys.length - 1 ? 0 : t / 2);
      if (r.next() < 0.8) box(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1));
    }
  // A few slanted faces and stray stubs.
  for (let i = 0; i < 4; i++) {
    const x = r.int(0, xs.at(-1)!);
    const y = r.int(0, ys.at(-1)!);
    faces.push({ a: { x, y }, b: { x: x + r.int(-3000, 3000), y: y + r.int(-400, 400) } });
  }
  return faces;
}

/** A random face edit on `plan`, or a drag made of preview steps and a commit. */
function randomEdit(r: Random, plan: Plan): Edit | { drag: Edit[] } {
  const face = r.pick(plan.wallFaces);
  const end = r.next() < 0.5 ? face.a : face.b;
  const nudge = () => ({ x: end.x + r.int(-400, 400), y: end.y + r.int(-400, 400) });
  const kind = r.int(0, 9);
  if (kind <= 1) {
    // Parallel to a face, near it (often a partner), or anywhere.
    const offset = r.int(-750, 750);
    const dx = face.b.x - face.a.x;
    const dy = face.b.y - face.a.y;
    const length = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [(-dy / length) * offset, (dx / length) * offset];
    const shift = r.int(-1500, 1500) / length;
    const a = { x: Math.round(face.a.x + nx + dx * shift), y: Math.round(face.a.y + ny + dy * shift) };
    const b = { x: Math.round(face.b.x + nx + dx * r.next()), y: Math.round(face.b.y + ny + dy * r.next()) };
    return { type: "addWallFaces", levelId: "level-1", faces: [{ a, b }] };
  }
  if (kind === 2) return { type: "deleteWallFaces", faceIds: [face.id] };
  if (kind === 3) return { type: "movePoint", levelId: "level-1", from: end, to: nudge() };
  if (kind === 4) return { type: "moveFace", faceId: face.id, distanceMm: r.int(-400, 400) };
  if (kind === 5) {
    const wall = r.pick(plan.walls);
    if (wall.faceIds.length !== 2) return { type: "moveFace", faceId: face.id, distanceMm: r.int(-400, 400) };
    return {
      type: "setWallThickness",
      wallId: wall.id,
      keepFaceId: r.pick(wall.faceIds),
      thicknessMm: r.int(50, 700),
    };
  }
  // A drag: previews moving further each frame, then the commit.
  const steps = r.int(3, 8);
  if (kind <= 7) {
    const [dx, dy] = [r.int(-80, 80), r.int(-80, 80)];
    const to = (i: number) => ({ x: end.x + dx * i, y: end.y + dy * i });
    return {
      drag: [
        ...Array.from({ length: steps }, (_, i): Edit => ({
          type: "movePoint",
          levelId: "level-1",
          from: end,
          to: to(i + 1),
          preview: true,
        })),
        { type: "movePoint", levelId: "level-1", from: end, to: to(steps) },
      ],
    };
  }
  const d = r.int(-80, 80);
  return {
    drag: [
      ...Array.from({ length: steps }, (_, i): Edit => ({
        type: "moveFace",
        faceId: face.id,
        distanceMm: d * (i + 1),
        preview: true,
      })),
      { type: "moveFace", faceId: face.id, distanceMm: d * steps },
    ],
  };
}

/** The Walls of `plan`'s faces paired from nothing: every face changed, no Walls to keep. */
function pairedFromScratch(plan: Plan): Plan {
  const none = { ...plan, walls: [] };
  return pairWalls(
    { ...none, wallFaces: [] },
    none,
    plan.wallFaces.map((f) => f.id),
  );
}

/** What pairing decides about a Wall (its height and material are the user's). */
const shape = (plan: Plan) =>
  plan.walls.map((w) => ({
    id: w.id,
    faceIds: w.faceIds,
    spans: w.spans,
    ...(w.faceIds.length === 2 ? { thicknessMm: w.thicknessMm } : {}),
  }));

const unpaired = (plan: Plan) => derive(plan).warnings.filter((w) => w.ruleId === "unpaired-wall-face");

function expectPairedAsFromScratch(plan: Plan, step: string) {
  const scratch = pairedFromScratch(plan);
  expect(shape(plan), step).toEqual(shape(scratch));
  expect(unpaired(plan), step).toEqual(unpaired(scratch));
}

/** `edit` applied, or null when the engine refuses it (a face too short, a Wall too thick). */
function attempt(plan: Plan, edit: Edit): Plan | null {
  try {
    return applyEdit(plan, edit);
  } catch (error) {
    if (error instanceof EditError) return null;
    throw error;
  }
}

describe("faces far apart on a large plan", () => {
  // Pairing looks only at what lies near a face; these pin how near "near" is.
  const add = (plan: Plan, faces: Seg[]) =>
    applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces });
  const wall = (y0: number, y1: number): Seg[] => [
    { a: { x: 0, y: y0 }, b: { x: 3500, y: y0 } },
    { a: { x: 0, y: y1 }, b: { x: 3500, y: y1 } },
  ];
  const lengths = (plan: Plan) => unpaired(plan).map((w) => w.params!.lengthMm);

  it("pairs faces 70 cm apart, and a face crossing a Wall's line up to 70 cm past its end is in its band there", () => {
    const thick = add(base, wall(0, 700));
    expect(thick.walls.filter((w) => w.faceIds.length === 2)).toHaveLength(1);
    // 20 cm Wall; a face across its line 60 cm past its end: only the stretches off the line warn.
    const crossing = add(add(base, wall(0, 200)), [{ a: { x: 4100, y: -1000 }, b: { x: 4100, y: 1000 } }]);
    expect(lengths(crossing)).toEqual([1000, 800]);
    // 80 cm past the end it is in no band.
    const past = add(add(base, wall(0, 200)), [{ a: { x: 4300, y: -1000 }, b: { x: 4300, y: 1000 } }]);
    expect(lengths(past)).toEqual([2000]);
  });
});

describe("Walls that pairing did not make", () => {
  it("works out the unpaired stretches of every face when the Plan's one-face Walls are missing (a v1 project)", () => {
    const faces: Seg[] = [
      { a: { x: 0, y: 0 }, b: { x: 3000, y: 0 } },
      { a: { x: 20_000, y: 0 }, b: { x: 24_000, y: 0 } },
    ];
    const drawn = applyEdit(base, { type: "addWallFaces", levelId: "level-1", faces });
    const v1 = { ...drawn, walls: [] };
    const moved = applyEdit(v1, { type: "moveFace", faceId: "wall-face-1", distanceMm: 100 });
    expect(unpaired(moved).map((w) => w.objectIds[1])).toEqual(["wall-face-1", "wall-face-2"]);
  });
});

describe("re-pairing around changed faces", () => {
  it.each([1, 2, 3, 4, 5, 6])(
    "pairs the Walls as if from scratch after every edit of a random sequence (seed %i)",
    (seed) => {
      const r = random(seed);
      let plan = applyEdit(base, { type: "addWallFaces", levelId: "level-1", faces: generatedFaces(r) });
      expectPairedAsFromScratch(plan, "generated plan");
      let applied = 0;
      for (let step = 0; step < 40; step++) {
        const edit = randomEdit(r, plan);
        if ("drag" in edit) {
          // Every preview starts from the same Plan, like the frames of a drag.
          const from = plan;
          for (const [i, frame] of edit.drag.entries()) {
            const next = attempt(from, frame);
            if (next === null) break;
            expectPairedAsFromScratch(next, `step ${step}, drag frame ${i}: ${JSON.stringify(frame)}`);
            if (i === edit.drag.length - 1) plan = next;
          }
        } else {
          const next = attempt(plan, edit);
          if (next === null) continue;
          expectPairedAsFromScratch(next, `step ${step}: ${JSON.stringify(edit)}`);
          plan = next;
        }
        applied++;
      }
      expect(applied).toBeGreaterThan(20);
    },
  );
});
