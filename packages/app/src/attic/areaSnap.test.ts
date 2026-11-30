import { describe, expect, it } from "vitest";
import { snapAreaPoint, type AreaSnapContext } from "./areaSnap.ts";

const LEVEL = "level-1";
const face = (id: string, a: [number, number], b: [number, number]) => ({
  id,
  levelId: LEVEL,
  a: { x: a[0], y: a[1] },
  b: { x: b[0], y: b[1] },
});
const context = (over: Partial<AreaSnapContext> = {}): AreaSnapContext => ({
  levelId: LEVEL,
  faces: [],
  areas: [],
  bands: null,
  radiusMm: 100,
  alt: false,
  shift: false,
  ...over,
});
const triangle = (x: number, y: number) => [
  { x, y },
  { x: x + 1000, y },
  { x: x + 1000, y: y + 1000 },
];
const degrees = (p: { x: number; y: number }, from = { x: 0, y: 0 }) =>
  Math.atan2(p.y - from.y, p.x - from.x) * (180 / Math.PI);
const polar = (deg: number, length: number) => ({
  x: length * Math.cos((deg * Math.PI) / 180),
  y: length * Math.sin((deg * Math.PI) / 180),
});

describe("snap priority", () => {
  it("snaps to another area's corner before anything else in reach", () => {
    const ctx = context({
      areas: [triangle(2000, 2000)],
      // A Wall face end and the grid are in reach of the cursor too, and nearer.
      faces: [face("f", [2040, 1990], [5000, 1990])],
    });
    expect(snapAreaPoint({ x: 2030, y: 1985 }, ctx)).toMatchObject({
      point: { x: 2000, y: 2000 },
      kind: "areaCorner",
    });
  });

  it("snaps onto another area's edge before a Wall face that is nearer", () => {
    const ctx = context({
      areas: [
        [
          { x: 0, y: 1060 },
          { x: 4000, y: 1060 },
          { x: 4000, y: 3000 },
        ],
      ],
      faces: [face("f", [-9000, 1000], [9000, 1000])],
    });
    // 20 mm from the face, 40 mm from the edge.
    expect(snapAreaPoint({ x: 1500, y: 1020 }, ctx)).toMatchObject({
      point: { x: 1500, y: 1060 },
      kind: "areaEdge",
    });
  });

  it("snaps to the top Level's Wall faces before Headroom band lines", () => {
    const ctx = context({
      faces: [face("f", [0, 1000], [8000, 1000])],
      bands: { eaves: [{ a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } }], radiiMm: [1020] },
    });
    // The band line is at y = 1020, 10 mm from the cursor; the face is 30 mm away.
    expect(snapAreaPoint({ x: 4000, y: 1030 }, ctx)).toMatchObject({
      point: { x: 4000, y: 1000 },
      kind: "face",
    });
  });

  it("snaps to a Headroom band line before the grid, on both sides of an Eave face", () => {
    const bands = { eaves: [{ a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } }], radiiMm: [1020] };
    expect(snapAreaPoint({ x: 3333, y: 1050 }, context({ bands }))).toMatchObject({
      point: { x: 3333, y: 1020 },
      kind: "band",
    });
    expect(snapAreaPoint({ x: 3333, y: -1050 }, context({ bands }))).toMatchObject({
      point: { x: 3333, y: -1020 },
      kind: "band",
    });
  });

  it("does not snap to band lines when the shading is off", () => {
    expect(snapAreaPoint({ x: 3333, y: 1050 }, context({ bands: null }))).toMatchObject({
      point: { x: 3300, y: 1100 },
      kind: "grid",
    });
  });

  it("falls back to a 10 cm grid", () => {
    expect(snapAreaPoint({ x: 1234, y: 5678 }, context())).toMatchObject({
      point: { x: 1200, y: 5700 },
      kind: "grid",
    });
  });

  it("snaps to the corners of the shape being drawn, so it can be closed", () => {
    const ctx = context({ draft: [{ x: 500, y: 500 }], from: { x: 3000, y: 500 } });
    expect(snapAreaPoint({ x: 520, y: 480 }, ctx)).toMatchObject({
      point: { x: 500, y: 500 },
      kind: "areaCorner",
    });
  });

  it("does nothing but round to whole mm while Alt is held", () => {
    const ctx = context({ alt: true, areas: [triangle(2000, 2000)] });
    expect(snapAreaPoint({ x: 2030.4, y: 1985.6 }, ctx)).toMatchObject({
      point: { x: 2030, y: 1986 },
      kind: null,
    });
  });
});

describe("angle snap, relative to the nearest face", () => {
  /** A face at 30 degrees, so 0, 45 and 90 are measured from it and not from the plan's axes. */
  const slant = face("slant", [0, 0], [8660, 5000]);

  it("holds 0 degrees along the nearest face", () => {
    const from = { x: 0, y: 600 };
    const ctx = context({ faces: [slant], from, radiusMm: 50 });
    const cursor = { x: polar(31, 3000).x, y: 600 + polar(31, 3000).y };
    const snapped = snapAreaPoint(cursor, ctx);
    expect(snapped).toMatchObject({ kind: "angle", angle: 0, relativeTo: "face" });
    expect(degrees(snapped.point, from)).toBeCloseTo(30, 1);
  });

  it("holds 90 degrees square to the nearest face", () => {
    const from = { x: 4000, y: 100 };
    const ctx = context({ faces: [slant], from, radiusMm: 50 });
    const cursor = { x: from.x + polar(120.5, 2000).x, y: from.y + polar(120.5, 2000).y };
    const snapped = snapAreaPoint(cursor, ctx);
    expect(snapped).toMatchObject({ kind: "angle", angle: 90, relativeTo: "face" });
    expect(degrees(snapped.point, from)).toBeCloseTo(120, 1);
  });

  it("holds 45 degrees from the nearest face", () => {
    const ctx = context({ faces: [slant], from: { x: 0, y: 0 }, radiusMm: 50 });
    const snapped = snapAreaPoint(polar(75.5, 2500), ctx);
    expect(snapped).toMatchObject({ kind: "angle", angle: 45, relativeTo: "face" });
    expect(degrees(snapped.point)).toBeCloseTo(75, 1);
  });

  it("rounds the length along the held angle to 10 cm", () => {
    const from = { x: 0, y: 600 };
    const ctx = context({ faces: [slant], from, radiusMm: 50 });
    const snapped = snapAreaPoint({ x: polar(30.2, 2543).x, y: 600 + polar(30.2, 2543).y }, ctx);
    expect(snapped.kind).toBe("angle");
    expect(Math.hypot(snapped.point.x - from.x, snapped.point.y - from.y)).toBeCloseTo(2500, -1);
  });

  it("measures from the plan's axes when there is no face", () => {
    const ctx = context({ from: { x: 0, y: 0 }, radiusMm: 50 });
    const snapped = snapAreaPoint({ x: 3003, y: 40 }, ctx);
    expect(snapped).toMatchObject({ point: { x: 3000, y: 0 }, kind: "angle", angle: 0 });
    expect(snapped.relativeTo).toBeUndefined();
  });

  it("is off while Shift is held: the point is free, on the grid", () => {
    const ctx = context({ from: { x: 0, y: 0 }, shift: true, radiusMm: 50 });
    expect(snapAreaPoint({ x: 3003, y: 40 }, ctx)).toMatchObject({ point: { x: 3000, y: 0 }, kind: "grid" });
    expect(snapAreaPoint({ x: 3003, y: 140 }, ctx).point).toEqual({ x: 3000, y: 100 });
  });

  it("gives way to a corner in reach", () => {
    const ctx = context({
      from: { x: 0, y: 0 },
      areas: [
        [
          { x: 3000, y: 60 },
          { x: 4000, y: 60 },
          { x: 4000, y: 2000 },
        ],
      ],
    });
    expect(snapAreaPoint({ x: 3010, y: 50 }, ctx)).toMatchObject({
      point: { x: 3000, y: 60 },
      kind: "areaCorner",
    });
  });
});
