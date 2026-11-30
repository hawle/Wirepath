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
