import { describe, expect, it } from "vitest";
import { snapPoint, type SnapContext } from "./snapping.ts";

const faces = [
  { id: "wall-face-1", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
  { id: "wall-face-2", levelId: "level-2", a: { x: 1000, y: 1000 }, b: { x: 2000, y: 1000 } },
];
const context = (over: Partial<SnapContext> = {}): SnapContext => ({
  faces,
  levelId: "level-1",
  radiusMm: 100,
  ...over,
});

describe("endpoint snap", () => {
  it("snaps to a Wall face endpoint within the radius", () => {
    expect(snapPoint({ x: 3950, y: 40 }, context())).toMatchObject({
      point: { x: 4000, y: 0 },
      kind: "endpoint",
    });
  });

  it("misses beyond the radius", () => {
    expect(snapPoint({ x: 3850, y: 300 }, context()).kind).toBeNull();
  });

  it("picks the nearest of several endpoints", () => {
    const ctx = context({ points: [{ x: 3990, y: 0 }] });
    expect(snapPoint({ x: 3980, y: 0 }, ctx).point).toEqual({ x: 3990, y: 0 });
  });

  it("ignores the faces of other Levels", () => {
    expect(snapPoint({ x: 1010, y: 1010 }, context()).kind).toBeNull();
  });

  it("snaps to the corners drawn so far", () => {
    const ctx = context({ points: [{ x: 500, y: 2000 }] });
    expect(snapPoint({ x: 530, y: 1980 }, ctx)).toMatchObject({
      point: { x: 500, y: 2000 },
      kind: "endpoint",
    });
  });

  it("wins over a face, angle or alignment snap that is also in reach", () => {
    // 36 mm from the endpoint at (4000, 0); the face, its extension and a vertical from the previous point are nearer.
    const ctx = context({ from: { x: 4000, y: 2000 } });
    expect(snapPoint({ x: 4030, y: 20 }, ctx)).toMatchObject({ kind: "endpoint", also: null });
  });
});

describe("face snap", () => {
  it("snaps onto a face between its ends and draws no guide", () => {
    expect(snapPoint({ x: 2000.4, y: 60 }, context())).toMatchObject({
      point: { x: 2000, y: 0 },
      kind: "face",
      also: null,
      guides: [],
    });
  });

  it("misses a face farther than the radius", () => {
    expect(snapPoint({ x: 2000, y: 150 }, context()).kind).toBeNull();
  });

  it("ignores the faces of other Levels", () => {
    expect(snapPoint({ x: 1500, y: 1040 }, context()).kind).toBeNull();
  });

  it("works on a sloped face", () => {
    const sloped = [{ id: "wall-face-3", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 4000, y: 4000 } }];
    expect(snapPoint({ x: 2000, y: 2060 }, context({ faces: sloped }))).toMatchObject({
      point: { x: 2030, y: 2030 },
      kind: "face",
    });
  });

  it("can leave out the faces being moved", () => {
    expect(snapPoint({ x: 2000, y: 60 }, context({ ignoreFaceIds: ["wall-face-1"] })).kind).toBeNull();
  });
});

describe("face extension snap", () => {
  it("snaps onto the line of a face beyond its end and draws the extension", () => {
    expect(snapPoint({ x: 6000, y: -50 }, context())).toMatchObject({
      point: { x: 6000, y: 0 },
      kind: "extension",
      guides: [{ a: { x: 4000, y: 0 }, b: { x: 6000, y: 0 } }],
    });
  });

  it("draws the guide from the nearer end", () => {
    expect(snapPoint({ x: -2000, y: 50 }, context()).guides).toEqual([
      { a: { x: 0, y: 0 }, b: { x: -2000, y: 0 } },
    ]);
  });

  it("misses a point farther than the radius from the line", () => {
    expect(snapPoint({ x: 6000, y: -300 }, context()).kind).toBeNull();
  });
});

describe("angle snap", () => {
  const from = { x: 1000, y: 1000 };

  it("snaps to horizontal from the previous point and draws the guide", () => {
    expect(snapPoint({ x: 3000, y: 1060 }, context({ from }))).toMatchObject({
      point: { x: 3000, y: 1000 },
      kind: "angle",
      angle: 0,
      guides: [{ a: from, b: { x: 3000, y: 1000 } }],
    });
  });

  it("snaps to vertical", () => {
    expect(snapPoint({ x: 1050, y: -2000 }, context({ from }))).toMatchObject({
      point: { x: 1000, y: -2000 },
      kind: "angle",
      angle: 90,
    });
  });

  it("snaps to 45° in any of the four diagonals", () => {
    expect(snapPoint({ x: 3000, y: 3050 }, context({ from }))).toMatchObject({ kind: "angle", angle: 45 });
    expect(snapPoint({ x: -1000, y: 3040 }, context({ from }))).toMatchObject({
      point: { x: -1020, y: 3020 },
      kind: "angle",
      angle: 45,
    });
  });

  it("misses when the direction is more than 5° off", () => {
    expect(snapPoint({ x: 3000, y: 1300 }, context({ from })).kind).toBeNull();
  });

  it("does nothing without a previous point", () => {
    expect(snapPoint({ x: 3000, y: 1060 }, context()).kind).toBeNull();
  });

  it("combines with a face: the angle line meets the face where it crosses", () => {
    const wall = [
      { id: "wall-face-5", levelId: "level-1", a: { x: 3000, y: -3000 }, b: { x: 3000, y: -500 } },
    ];
    const ctx = context({ faces: wall, from: { x: 1000, y: -1500 } });
    expect(snapPoint({ x: 2960, y: -1450 }, ctx)).toMatchObject({
      point: { x: 3000, y: -1500 },
      kind: "face",
      also: "angle",
    });
  });
});

describe("alignment snap", () => {
  const corners = [{ x: 2500, y: 3000 }];

  it("snaps to the vertical through another corner and draws a guide to it", () => {
    expect(snapPoint({ x: 2540, y: 800 }, context({ points: corners }))).toMatchObject({
      point: { x: 2500, y: 800 },
      kind: "alignment",
      guides: [{ a: corners[0], b: { x: 2500, y: 800 } }],
    });
  });

  it("snaps to the horizontal through another corner", () => {
    expect(snapPoint({ x: -900, y: 3040 }, context({ points: corners }))).toMatchObject({
      point: { x: -900, y: 3000 },
      kind: "alignment",
    });
  });

  it("aligns with two corners at once", () => {
    const two = [...corners, { x: -1000, y: 1800 }];
    const result = snapPoint({ x: 2540, y: 1830 }, context({ points: two }));
    expect(result).toMatchObject({ point: { x: 2500, y: 1800 }, kind: "alignment", also: null });
    expect(result.guides).toHaveLength(2);
    expect(result.guides).toContainEqual({ a: two[0], b: { x: 2500, y: 1800 } });
    expect(result.guides).toContainEqual({ a: two[1], b: { x: 2500, y: 1800 } });
  });

  it("aligns with the end of a Wall face", () => {
    expect(snapPoint({ x: 4060, y: 2000 }, context()).kind).toBe("alignment");
  });

  it("misses when no corner is in line", () => {
    expect(snapPoint({ x: 2700, y: 800 }, context({ points: corners })).kind).toBeNull();
  });

  it("combines with the angle: the angle line meets the corner's vertical", () => {
    const ctx = context({ points: corners, from: { x: 0, y: 1000 } });
    expect(snapPoint({ x: 2520, y: 1010 }, ctx)).toMatchObject({
      point: { x: 2500, y: 1000 },
      kind: "alignment",
      also: "angle",
    });
  });
});

describe("priority", () => {
  it("prefers a face to an angle when each applies alone", () => {
    // The previous point's horizontal is 60 mm from the cursor, the face 40 mm, and they run parallel.
    const ctx = context({ from: { x: 0, y: 100 } });
    expect(snapPoint({ x: 3000, y: 40 }, ctx)).toMatchObject({ kind: "face", point: { x: 3000, y: 0 } });
  });

  it("prefers an angle to an alignment when each applies alone", () => {
    const ctx = context({ from: { x: 5000, y: 3000 }, points: [{ x: 9000, y: 3050 }] });
    expect(snapPoint({ x: 7040, y: 3020 }, ctx)).toMatchObject({
      kind: "angle",
      point: { x: 7040, y: 3000 },
    });
  });

  it("prefers the nearer of two snaps of the same rank", () => {
    const ctx = context({
      points: [
        { x: 2500, y: 3000 },
        { x: 2530, y: -3000 },
      ],
    });
    expect(snapPoint({ x: 2520, y: 1800 }, ctx).point.x).toBe(2530);
  });
});

describe("configuring a tool's snaps", () => {
  it("uses only the snappers it lists", () => {
    const ctx = context({ snaps: ["endpoint"] });
    expect(snapPoint({ x: 2000, y: 60 }, ctx).kind).toBeNull();
    expect(snapPoint({ x: 3950, y: 40 }, ctx).kind).toBe("endpoint");
  });

  it("can allow faces but not their extensions", () => {
    const ctx = context({ snaps: ["face"] });
    expect(snapPoint({ x: 2000, y: 60 }, ctx).kind).toBe("face");
    expect(snapPoint({ x: 6000, y: -50 }, ctx).kind).toBeNull();
  });
});

describe("snapping off", () => {
  it("leaves the point under the cursor, on whole millimetres", () => {
    expect(snapPoint({ x: 3950.4, y: 40.6 }, context({ off: true, from: { x: 0, y: 0 } }))).toEqual({
      point: { x: 3950, y: 41 },
      kind: null,
      also: null,
      angle: null,
      guides: [],
    });
  });

  it("leaves the point free, on whole millimetres, when nothing is near", () => {
    expect(snapPoint({ x: 2500.4, y: 1300.6 }, context())).toMatchObject({
      point: { x: 2500, y: 1301 },
      kind: null,
    });
  });
});

describe("snapping along a line", () => {
  // A corner at (0, 0) sliding along the line y = 0.
  const along = { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 } };
  const crossing = { id: "wall-face-9", levelId: "level-1", a: { x: 3000, y: 500 }, b: { x: 3000, y: 2000 } };
  const ctx = (over: Partial<SnapContext> = {}) =>
    context({ faces: [crossing], along, snaps: ["endpoint", "face", "extension", "alignment"], ...over });

  it("keeps the point on the line, at the cursor's foot, when nothing is near", () => {
    expect(snapPoint({ x: 1500.4, y: 240 }, ctx())).toMatchObject({ point: { x: 1500, y: 0 }, kind: null });
  });

  it("snaps where another face's line crosses it, even with the cursor off the line", () => {
    expect(snapPoint({ x: 2950, y: 240 }, ctx())).toMatchObject({
      point: { x: 3000, y: 0 },
      kind: "extension",
      guides: [{ a: { x: 3000, y: 500 }, b: { x: 3000, y: 0 } }],
    });
  });

  it("snaps where it lines up with a corner", () => {
    const aligned = ctx({ faces: [], points: [{ x: 1200, y: 900 }] });
    expect(snapPoint({ x: 1250, y: 30 }, aligned)).toMatchObject({
      point: { x: 1200, y: 0 },
      kind: "alignment",
    });
  });

  it("stays on the line with snapping off", () => {
    expect(snapPoint({ x: 2950.4, y: 240 }, ctx({ off: true }))).toMatchObject({
      point: { x: 2950, y: 0 },
      kind: null,
    });
  });
});

/*
 * Cases from tracing docs/fp-02.jpg (e2e/fp02.e2e.ts) in a 1500 x 2400 window, where the 10 px
 * snap radius is about 143 mm. The faces, cursors and previous corners are the spec's there.
 */
describe("tracing fp-02", () => {
  const fp02 = (faces: SnapContext["faces"], over: Partial<SnapContext> = {}): SnapContext => ({
    faces,
    levelId: "level-1",
    radiusMm: 143,
    tracing: true,
    ...over,
  });
  const face = (id: string, a: { x: number; y: number }, b: { x: number; y: number }) => ({
    id,
    levelId: "level-1",
    a,
    b,
  });
  const outerLeft = face("wall-face-43", { x: -6319, y: -13399 }, { x: -6319, y: 6597 });
  const linenTop = face("wall-face-17", { x: -1266, y: -3897 }, { x: -2304, y: -3897 });

  describe("a line from a Wall far away doesn't pull a corner along the face or angle line it is on", () => {
    it("on a face: the Linen's top Wall, 4 m away and 13 mm off, lines up with it", () => {
      // The Wall between the Bath and Bed 2 starts on the outer Wall's inner face.
      expect(snapPoint({ x: -6318.8, y: -3883.9 }, fp02([outerLeft, linenTop]))).toMatchObject({
        point: { x: -6319, y: -3884 },
        kind: "face",
        also: null,
      });
    });

    it("on the angle line: Bed 4's Wall across the Entry, 64 mm off", () => {
      // The corner where the Entry's west Wall gets thinner, straight up from the last corner.
      const bed4Bottom = face("wall-face-23", { x: -2304, y: -90 }, { x: -1430, y: -90 });
      const last = { x: -3380, y: 1377 };
      const ctx = fp02([bed4Bottom], { from: last, points: [last] });
      expect(snapPoint({ x: -3380.1, y: -154 }, ctx)).toMatchObject({
        point: { x: -3380, y: -154 },
        kind: "angle",
        also: null,
      });
    });

    it("on the angle line: the porch pier's face, 7 m down and 45 mm off", () => {
      // The corner of Bed 4's robe front, along from the robe's top Wall.
      const pier = face("wall-face-56", { x: -1670, y: 5234 }, { x: -1670, y: 5840 });
      const last = { x: -2304, y: -2055 };
      const ctx = fp02([pier], { from: last, points: [last] });
      expect(snapPoint({ x: -1715.5, y: -2054.9 }, ctx)).toMatchObject({
        point: { x: -1715, y: -2055 },
        kind: "angle",
      });
    });

    it("still lines up with the corners of the shape being drawn", () => {
      const ctx = fp02([outerLeft], { points: [{ x: -5000, y: -3000 }] });
      expect(snapPoint({ x: -6318.8, y: -3040 }, ctx)).toMatchObject({
        point: { x: -6319, y: -3000 },
        kind: "face",
        also: "alignment",
      });
    });

    it("still lines up a free point with another Wall", () => {
      expect(snapPoint({ x: -4000, y: -3870 }, fp02([linenTop]))).toMatchObject({
        point: { x: -4000, y: -3897 },
        kind: "extension",
      });
    });

    it("without an image to trace, the line does pull it: the Walls are meant to line up", () => {
      const ctx = fp02([outerLeft, linenTop], { tracing: false });
      expect(snapPoint({ x: -6318.8, y: -3883.9 }, ctx)).toMatchObject({
        point: { x: -6319, y: -3897 },
        kind: "face",
        also: "extension",
      });
    });
  });

  describe("the face under the cursor wins over an endpoint that isn't on it", () => {
    // The Garage's top Wall ends on the Bed 4 / Garage Wall (9 cm thick): the cursor is on that
    // Wall's Garage-side face, and its corridor-side face ends 90 mm away.
    const corridor = face("wall-face-18", { x: -2394, y: 0 }, { x: -1520, y: 0 });
    const corridorDown = face("wall-face-21", { x: -1520, y: 0 }, { x: -1520, y: 4994 });
    const garageSide = face("wall-face-26", { x: -1430, y: -90 }, { x: -1430, y: 5234 });
    const faces = [corridor, corridorDown, garageSide];

    it("the Garage's top lands on the face, in line with the corridor face (a near Wall's line)", () => {
      const last = { x: 919, y: 0 };
      const ctx = fp02(faces, { from: last, points: [last] });
      expect(snapPoint({ x: -1430.3, y: 0.1 }, ctx)).toMatchObject({
        point: { x: -1430, y: 0 },
        kind: "face",
      });
    });

    it("with or without an image", () => {
      // The corridor face's end is 108 mm away, its line 60 mm: it lands where that line crosses.
      for (const tracing of [true, false])
        expect(snapPoint({ x: -1430.3, y: 60 }, fp02(faces, { tracing }))).toMatchObject({
          point: { x: -1430, y: 0 },
          kind: "face",
          also: "extension",
        });
    });

    it("an endpoint on the face under the cursor still wins", () => {
      expect(snapPoint({ x: -1432, y: -80 }, fp02(faces))).toMatchObject({
        point: { x: -1430, y: -90 },
        kind: "endpoint",
      });
    });
  });

  it("while tracing, a crossing nearer than an endpoint on the same face wins", () => {
    // The Ens's top Wall ends on the Entry's west Wall, 41 mm above the corner where that Wall's
    // Bed 2 side ends; the cursor is on the angle line from the Wall's other end.
    const bed2Side = face("wall-face-37", { x: -3470, y: -154 }, { x: -3470, y: -7501 });
    const last = { x: -6319, y: -195 };
    const ctx = fp02([bed2Side], { from: last, points: [last] });
    expect(snapPoint({ x: -3470.1, y: -195.1 }, ctx)).toMatchObject({
      point: { x: -3470, y: -195 },
      kind: "face",
    });
    expect(snapPoint({ x: -3470.1, y: -195.1 }, { ...ctx, tracing: false }).kind).toBe("endpoint");
  });
});
