import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { labelPoint, levelBounds, regionAreaM2, wallBandPolygon } from "./geometry.ts";

const square = (x: number, y: number, size: number) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

describe("regionAreaM2", () => {
  it("is the outline's area in square metres", () => {
    expect(
      regionAreaM2({
        outline: [
          { x: 0, y: 0 },
          { x: 3200, y: 0 },
          { x: 3200, y: 5600 },
          { x: 0, y: 5600 },
        ],
        holes: [],
      }),
    ).toBeCloseTo(17.92);
  });

  it("does not depend on the winding of the outline", () => {
    const reversed = square(0, 0, 2000).reverse();
    expect(regionAreaM2({ outline: reversed, holes: [] })).toBeCloseTo(4);
  });

  it("leaves out the rooms cut out as holes", () => {
    expect(regionAreaM2({ outline: square(0, 0, 4000), holes: [square(1000, 1000, 1000)] })).toBeCloseTo(15);
  });
});

describe("labelPoint", () => {
  it("is the middle of a rectangle", () => {
    expect(labelPoint({ outline: square(0, 0, 4000), holes: [] })).toEqual({ x: 2000, y: 2000 });
  });

  it("stays inside an L-shaped room whose centroid is outside it", () => {
    // A thin L: the centroid of its outline lies in the notch.
    const l = [
      { x: 0, y: 0 },
      { x: 10000, y: 0 },
      { x: 10000, y: 1000 },
      { x: 1000, y: 1000 },
      { x: 1000, y: 10000 },
      { x: 0, y: 10000 },
    ];
    const p = labelPoint({ outline: l, holes: [] });
    const inArm =
      (p.y >= 0 && p.y <= 1000 && p.x >= 0 && p.x <= 10000) ||
      (p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 10000);
    expect(inArm).toBe(true);
  });

  it("stays out of a hole", () => {
    const p = labelPoint({ outline: square(0, 0, 4000), holes: [square(1500, 1500, 1000)] });
    const inHole = p.x > 1500 && p.x < 2500 && p.y > 1500 && p.y < 2500;
    expect(inHole).toBe(false);
  });
});

describe("wallBandPolygon", () => {
  const faces = new Map([
    ["f1", { id: "f1", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } }],
    ["f2", { id: "f2", levelId: "level-1", a: { x: 4000, y: 300 }, b: { x: 0, y: 300 } }],
  ]);
  const wall = (spans: [number, number][]) => ({
    id: "wall:f1+f2",
    faceIds: ["f1", "f2"] as [string, string],
    spans: spans.map(([fromMm, toMm]) => ({ fromMm, toMm })) as [
      { fromMm: number; toMm: number },
      { fromMm: number; toMm: number },
    ],
    thicknessMm: 300,
    heightMm: 2700,
    material: "",
    pinned: true,
  });

  it("is the band between two faces over their spans, not twisted for antiparallel faces", () => {
    // f2 runs the other way, so its span 0..3000 is x = 4000 .. 1000
    const polygon = wallBandPolygon(
      wall([
        [1000, 4000],
        [0, 3000],
      ]),
      faces,
    );
    expect(polygon).toEqual([
      { x: 1000, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 300 },
      { x: 1000, y: 300 },
    ]);
  });

  it("has no band for a Wall of one face, whose thickness is not known", () => {
    const single = {
      ...wall([
        [0, 4000],
        [0, 4000],
      ]),
      faceIds: ["f1"] as [string],
      spans: [{ fromMm: 0, toMm: 4000 }] as [{ fromMm: number; toMm: number }],
    };
    expect(wallBandPolygon(single, faces)).toBeNull();
  });

  it("has no band when a face is gone", () => {
    expect(
      wallBandPolygon(
        {
          ...wall([
            [0, 1],
            [0, 1],
          ]),
          faceIds: ["f1", "missing"],
        },
        faces,
      ),
    ).toBeNull();
  });
});

describe("levelBounds", () => {
  let sample: Plan;
  beforeAll(async () => {
    sample = (await createProjectFromSample(createMemoryFolder())).plan;
  });

  it("covers the Wall faces of the Level", () => {
    expect(levelBounds(sample, "level-1")).toEqual({ minX: -12294, minY: -7529, maxX: 5803, maxY: 1776 });
  });

  it("is null for a Level with nothing drawn", () => {
    expect(levelBounds({ ...sample, wallFaces: [], roomDividers: [], spaces: [] }, "level-1")).toBeNull();
  });
});
