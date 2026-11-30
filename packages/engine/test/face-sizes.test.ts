import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  clampedOnFaces,
  createMemoryFolder,
  createProject,
  EditError,
  type Edit,
  derive,
  type Plan,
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

const add = (plan: Plan, ...faces: Seg[]): Plan =>
  deepFreeze(
    applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: faces.map(([a, b]) => ({ a, b })) }),
  );

const apply = (plan: Plan, edit: Edit): Plan => deepFreeze(applyEdit(plan, edit));

const face = (plan: Plan, id: string) => plan.wallFaces.find((f) => f.id === id)!;
const ends = (plan: Plan, id: string) => [face(plan, id).a, face(plan, id).b];

const rect = (x0: number, y0: number, x1: number, y1: number): Seg[] => [
  [p(x0, y0), p(x1, y0)],
  [p(x1, y0), p(x1, y1)],
  [p(x1, y1), p(x0, y1)],
  [p(x0, y1), p(x0, y0)],
];

/** The outline of the Level's one room, as sorted `x,y` corners. */
const outline = (plan: Plan): string[] => {
  const room = plan.spaces.find((s) => s.kind === "room");
  return room?.kind === "room" ? room.polygon.outline.map((q) => `${q.x},${q.y}`).sort() : [];
};

const notEnclosed = (plan: Plan) =>
  derive(plan)
    .warnings.filter((w) => w.ruleId === "room-not-enclosed")
    .flatMap((w) => w.objectIds)
    .sort();

const door = (id: string, wallFaceId: string, offsetMm: number, widthMm = 900) => ({
  id,
  wallFaceId,
  type: "passage",
  kind: "door" as const,
  offsetMm,
  widthMm,
  heightMm: 2100,
  sillMm: 0,
  hinge: "none" as const,
});

/** The Walls as `faces thickness spans`, sorted, for compact assertions. */
const walls = (plan: Plan): string[] =>
  plan.walls
    .map(
      (w) =>
        `${w.faceIds.join("+")} ${w.thicknessMm} ${w.spans.map((s) => `${s.fromMm}-${s.toMm}`).join(" ")}`,
    )
    .sort();

describe("moving a face across its normal", () => {
  it("moves the face straight across, carrying the faces joined at its ends and the T-junction ends on it", () => {
    // wall-face-1 runs along y = 0; -2 and -3 join its ends, -4 ends on it halfway (a T-junction).
    const plan = add(
      base,
      [p(0, 0), p(4000, 0)],
      [p(0, 0), p(0, 3000)],
      [p(4000, 0), p(4000, 3000)],
      [p(2000, 0), p(2000, 3000)],
    );

    // The normal of a face running from a to b is (-dy, dx): +y for wall-face-1.
    const next = apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 500 });

    expect(ends(next, "wall-face-1")).toEqual([p(0, 500), p(4000, 500)]);
    expect(ends(next, "wall-face-2")).toEqual([p(0, 500), p(0, 3000)]);
    expect(ends(next, "wall-face-3")).toEqual([p(4000, 500), p(4000, 3000)]);
    expect(ends(next, "wall-face-4")).toEqual([p(2000, 500), p(2000, 3000)]);
  });

  it("pairs the Walls again: a face moved near a parallel face forms a Wall at the new distance", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(0, 500), p(4000, 500)]);

    const next = apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 300 });

    expect(walls(next)).toEqual(["wall-face-1+wall-face-2 200 0-4000 0-4000"]);
  });

  it("keeps the T-junction ends on a joined face that turns on it", () => {
    // wall-face-2 runs slanted from wall-face-1's end; wall-face-3 ends halfway along it.
    const plan = add(
      base,
      [p(0, 0), p(4000, 0)],
      [p(4000, 0), p(6000, 3000)],
      [p(5000, 1500), p(7000, 1500)],
    );

    const next = apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 1000 });

    expect(ends(next, "wall-face-2")).toEqual([p(4000, 1000), p(6000, 3000)]);
    // Still 1803 mm from the end that stayed, now on the turned face.
    expect(ends(next, "wall-face-3")).toEqual([p(4725, 1725), p(7000, 1500)]);
  });

  it("leaves the T-junction ends past a shortened joined face's new end where they are, never on one point", () => {
    // wall-face-4 (left side) and the partitions wall-face-5 / -6 end on it at y = 3000 and 2000;
    // moving the top face down to y = 3500 shortens it to 500 mm.
    const plan = add(
      base,
      ...rect(0, 0, 4000, 4000),
      [p(0, 3000), p(4000, 3000)],
      [p(0, 2000), p(4000, 2000)],
    );

    const next = apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 3500 });

    expect(ends(next, "wall-face-4")).toEqual([p(0, 4000), p(0, 3500)]);
    expect(ends(next, "wall-face-5")[0]).toEqual(p(0, 3000));
    expect(ends(next, "wall-face-6")[0]).toEqual(p(0, 2000));
  });

  it("raises Room not enclosed for the room whose wall end was left behind by a move", () => {
    const traced = add(base, ...rect(0, 0, 4000, 4000), [p(0, 3000), p(4000, 3000)]);
    const plan = apply(traced, { type: "addRoom", levelId: "level-1", point: p(2000, 3500), name: "Store" });
    expect(notEnclosed(plan)).toEqual([]);

    const next = apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 3500 });

    expect(notEnclosed(next)).toEqual(["space-2"]);
  });

  it("keeps the Openings on the moved face, and pulls back one on a joined face the move shortens", () => {
    const traced = add(base, [p(0, 0), p(4000, 0)], [p(0, 0), p(0, 3000)]);
    const plan = deepFreeze({
      ...traced,
      openings: [door("opening-1", "wall-face-1", 1000), door("opening-2", "wall-face-2", 100)],
    });

    const next = apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 1000 });

    expect(next.openings[0]).toBe(plan.openings[0]);
    // wall-face-2 lost 1000 mm at its start; its door keeps to the face, at the start.
    expect(next.openings[1]).toMatchObject({ offsetMm: 0, widthMm: 900 });
  });

  it("leaves the room re-trace out of a drag preview and re-traces on commit", () => {
    // wall-face-5 hangs from the bottom face into the room; moving the top face onto its free end
    // splits the room's loop.
    const traced = add(base, ...rect(0, 0, 4000, 3000), [p(2000, 3000), p(2000, 1000)]);
    const plan = apply(traced, { type: "addRoom", levelId: "level-1", point: p(500, 1500), name: "Living" });

    const edit = { type: "moveFace", faceId: "wall-face-1", distanceMm: 1000 } as const;
    const preview = apply(plan, { ...edit, preview: true });
    const committed = apply(plan, edit);

    expect(outline(preview)).toEqual(["0,1000", "0,3000", "4000,1000", "4000,3000"]);
    // Re-traced: the room is now one half of the split loop.
    expect(outline(committed)).toHaveLength(4);
    expect(outline(committed)).toEqual(expect.arrayContaining(["2000,1000", "2000,3000"]));
    expect(preview.wallFaces).toEqual(committed.wallFaces);
  });

  it("names what it pulled back onto a shortened face: an Opening and a wall device", () => {
    const traced = add(base, [p(0, 0), p(4000, 0)], [p(0, 0), p(0, 3000)]);
    const outdoor = traced.spaces[0]!.id;
    const plan = deepFreeze({
      ...traced,
      openings: [door("opening-1", "wall-face-2", 100), door("opening-2", "wall-face-2", 2000)],
      devices: [
        {
          id: "device-1",
          type: "socket",
          spaceId: outdoor,
          mount: "wall" as const,
          wallFaceId: "wall-face-2",
          offsetMm: 300,
          heightMm: 300,
        },
      ],
    });

    const next = apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 1000 });

    // opening-2 and the device's place along the face only kept their distance from the end that stayed.
    expect(clampedOnFaces(plan, next)).toEqual(["opening-1", "device-1"]);
    expect(next.devices[0]).toMatchObject({ offsetMm: 0 });
    expect(
      clampedOnFaces(plan, apply(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: -500 })),
    ).toEqual([]);
  });

  it("refuses a face that does not exist and returns the same Plan for no move", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)]);
    expect(() => applyEdit(plan, { type: "moveFace", faceId: "wall-face-9", distanceMm: 10 })).toThrow(
      EditError,
    );
    expect(applyEdit(plan, { type: "moveFace", faceId: "wall-face-1", distanceMm: 0 })).toBe(plan);
  });
});

describe("setting a face's length and direction", () => {
  it("moves the face's end b along it to the typed length, and the faces joined there follow", () => {
    // wall-face-2 joins wall-face-1's b; wall-face-3 ends halfway along wall-face-1 (a T-junction).
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(4000, 0), p(4000, 3000)], [p(2000, 0), p(2000, 3000)]);

    const next = apply(plan, { type: "setFaceLength", faceId: "wall-face-1", lengthMm: 5000 });

    expect(ends(next, "wall-face-1")).toEqual([p(0, 0), p(5000, 0)]);
    expect(ends(next, "wall-face-2")).toEqual([p(5000, 0), p(4000, 3000)]);
    // The T-junction end keeps its distance from a.
    expect(ends(next, "wall-face-3")).toEqual([p(2000, 0), p(2000, 3000)]);
  });

  it("leaves the T-junction ends past a shorter face's new end where they are, and carries those on the joined face", () => {
    // wall-face-3 and -4 end on wall-face-1 at x = 1000 and 3000; wall-face-5 ends halfway along
    // wall-face-2, which joins wall-face-1's b.
    const plan = add(
      base,
      [p(0, 0), p(4000, 0)],
      [p(4000, 0), p(4000, 4000)],
      [p(1000, 0), p(1000, 3000)],
      [p(3000, 0), p(3000, 3000)],
      [p(4000, 2000), p(6000, 2000)],
    );

    const next = apply(plan, { type: "setFaceLength", faceId: "wall-face-1", lengthMm: 2000 });

    expect(ends(next, "wall-face-1")).toEqual([p(0, 0), p(2000, 0)]);
    expect(ends(next, "wall-face-3")).toEqual(ends(plan, "wall-face-3"));
    expect(ends(next, "wall-face-4")).toEqual(ends(plan, "wall-face-4"));
    expect(ends(next, "wall-face-2")).toEqual([p(2000, 0), p(4000, 4000)]);
    // Still 2000 mm from wall-face-2's end that stayed, now on the turned face.
    expect(ends(next, "wall-face-5")).toEqual([p(3106, 2211), p(6000, 2000)]);
  });

  it("raises Room not enclosed for the room whose wall end is past the new end, and keeps two ends apart", () => {
    const traced = add(
      base,
      [p(0, 0), p(4000, 0)],
      [p(0, 0), p(0, 3000)],
      [p(0, 3000), p(3000, 3000)],
      [p(3000, 0), p(3000, 3000)],
    );
    const plan = apply(traced, { type: "addRoom", levelId: "level-1", point: p(1000, 1000), name: "West" });
    expect(notEnclosed(plan)).toEqual([]);

    const next = apply(plan, { type: "setFaceLength", faceId: "wall-face-1", lengthMm: 2000 });

    expect(ends(next, "wall-face-4")[0]).toEqual(p(3000, 0));
    expect(notEnclosed(next)).toEqual(["space-2"]);

    const two = add(base, [p(0, 0), p(4000, 0)], [p(1000, 0), p(1000, 3000)], [p(3000, 0), p(3000, 3000)]);
    const short = apply(two, { type: "setFaceLength", faceId: "wall-face-1", lengthMm: 500 });
    expect(ends(short, "wall-face-2")[0]).toEqual(p(1000, 0));
    expect(ends(short, "wall-face-3")[0]).toEqual(p(3000, 0));
  });

  it("pulls back an Opening and names it when the face gets too short for it", () => {
    const traced = add(base, [p(0, 0), p(4000, 0)]);
    const plan = deepFreeze({ ...traced, openings: [door("opening-1", "wall-face-1", 2500)] });

    const next = apply(plan, { type: "setFaceLength", faceId: "wall-face-1", lengthMm: 3000 });

    expect(next.openings[0]).toMatchObject({ offsetMm: 2100, widthMm: 900 });
    expect(clampedOnFaces(plan, next)).toEqual(["opening-1"]);
  });

  it("turns the face about its end a to the typed direction, counter-clockwise on screen from the plan's x axis", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(4000, 0), p(4000, 3000)]);

    // The plan's y axis points down on screen: 90° points up, to -y.
    const up = apply(plan, { type: "setFaceDirection", faceId: "wall-face-1", angleDeg: 90 });
    expect(ends(up, "wall-face-1")).toEqual([p(0, 0), p(0, -4000)]);
    expect(ends(up, "wall-face-2")).toEqual([p(0, -4000), p(4000, 3000)]);

    const slanted = apply(plan, { type: "setFaceDirection", faceId: "wall-face-1", angleDeg: 30 });
    expect(face(slanted, "wall-face-1").b).toEqual(p(3464, -2000));
  });

  it("refuses a length that is not above zero and a direction that is not a number", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)]);
    expect(() => applyEdit(plan, { type: "setFaceLength", faceId: "wall-face-1", lengthMm: 0 })).toThrow(
      EditError,
    );
    expect(() =>
      applyEdit(plan, { type: "setFaceDirection", faceId: "wall-face-1", angleDeg: Number.NaN }),
    ).toThrow(EditError);
    expect(applyEdit(plan, { type: "setFaceLength", faceId: "wall-face-1", lengthMm: 4000 })).toBe(plan);
  });
});

describe("setting a Wall's thickness", () => {
  const wallOf = (plan: Plan, a: string, b: string) =>
    plan.walls.find((w) => w.faceIds.length === 2 && w.faceIds.includes(a) && w.faceIds.includes(b))!;

  it("rebuilds the partner face parallel to the kept face at the typed thickness, and what is on it follows", () => {
    // wall-face-2 is slightly out of parallel (200 to 260 mm from wall-face-1); wall-face-3 joins its
    // end b and wall-face-4 ends on it halfway (a T-junction).
    const plan = add(
      base,
      [p(0, 0), p(4000, 0)],
      [p(0, 200), p(4000, 260)],
      [p(4000, 260), p(4000, 3000)],
      [p(2000, 230), p(2000, 3000)],
    );
    const wall = wallOf(plan, "wall-face-1", "wall-face-2");

    const next = apply(plan, {
      type: "setWallThickness",
      wallId: wall.id,
      keepFaceId: "wall-face-1",
      thicknessMm: 300,
    });

    expect(ends(next, "wall-face-1")).toEqual(ends(plan, "wall-face-1"));
    expect(ends(next, "wall-face-2")).toEqual([p(0, 300), p(4000, 300)]);
    expect(ends(next, "wall-face-3")).toEqual([p(4000, 300), p(4000, 3000)]);
    expect(ends(next, "wall-face-4")).toEqual([p(2000, 300), p(2000, 3000)]);
    expect(wallOf(next, "wall-face-1", "wall-face-2")).toMatchObject({
      thicknessMm: 300,
      spans: [
        { fromMm: 0, toMm: 4000 },
        { fromMm: 0, toMm: 4000 },
      ],
    });
  });

  it("keeps the partner on its side of the kept face, whichever face is kept", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(0, 200), p(4000, 200)]);
    const wall = wallOf(plan, "wall-face-1", "wall-face-2");

    const next = apply(plan, {
      type: "setWallThickness",
      wallId: wall.id,
      keepFaceId: "wall-face-2",
      thicknessMm: 120,
    });

    expect(ends(next, "wall-face-1")).toEqual([p(0, 80), p(4000, 80)]);
    expect(ends(next, "wall-face-2")).toEqual(ends(plan, "wall-face-2"));
  });

  it("refuses an unpaired stretch, a face not in the Wall and a thickness the faces would not pair at", () => {
    const plan = add(base, [p(0, 0), p(4000, 0)], [p(0, 200), p(3000, 200)]);
    const wall = wallOf(plan, "wall-face-1", "wall-face-2");
    const unpaired = plan.walls.find((w) => w.faceIds.length === 1)!;
    const set = (wallId: string, keepFaceId: string, thicknessMm: number) => () =>
      applyEdit(plan, { type: "setWallThickness", wallId, keepFaceId, thicknessMm });

    expect(set(unpaired.id, "wall-face-1", 300)).toThrow(EditError);
    expect(set(wall.id, "wall-face-3", 300)).toThrow(EditError);
    expect(set(wall.id, "wall-face-1", 40)).toThrow(/5.*70 cm/);
    expect(set(wall.id, "wall-face-1", 710)).toThrow(EditError);
    expect(set("wall-9", "wall-face-1", 300)).toThrow(EditError);
  });
});
