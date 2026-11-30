import { describe, expect, it } from "vitest";
import { inkRuns, oppositeWallEdge, type PixelGrid } from "./wallEdges.ts";

/** A white image with dark rectangles ([x0, y0, x1, y1), in pixels) painted on it. */
function image(width: number, height: number, dark: [number, number, number, number][]): PixelGrid {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x0, y0, x1, y1] of dark)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 80;
      }
  return { width, height, data };
}

/** 10 mm per pixel, the image's top left at the plan origin. */
const placement = { offset: { x: 0, y: 0 }, mmPerPx: 10 };
const range = { minMm: 50, maxMm: 700 };

describe("oppositeWallEdge", () => {
  // A horizontal wall 24 px (240 mm) thick, rows 20 to 43, columns 5 to 94.
  const wall = image(100, 100, [[5, 20, 95, 44]]);
  const top = { a: { x: 100, y: 200 }, b: { x: 900, y: 200 } };

  it("finds the far edge of a filled wall from the face on its near edge", () => {
    expect(oppositeWallEdge(wall, placement, top, 1, range)).toBeCloseTo(240, -1);
  });

  it("finds it from the other side too", () => {
    const bottom = { a: { x: 100, y: 440 }, b: { x: 900, y: 440 } };
    expect(oppositeWallEdge(wall, placement, bottom, -1, range)).toBeCloseTo(240, -1);
  });

  it("finds nothing on the side where there is no wall", () => {
    expect(oppositeWallEdge(wall, placement, top, -1, range)).toBeNull();
  });

  it("finds nothing when the wall is thicker than the range", () => {
    const thick = image(100, 100, [[5, 20, 95, 100]]);
    expect(oppositeWallEdge(thick, placement, top, 1, range)).toBeNull();
  });

  it("finds nothing when the wall is thinner than the range", () => {
    const thin = image(100, 100, [[5, 20, 95, 23]]);
    expect(oppositeWallEdge(thin, placement, top, 1, range)).toBeNull();
  });

  it("ignores a window gap across part of the face", () => {
    const withWindow = image(100, 100, [
      [5, 20, 40, 44],
      [60, 20, 95, 44],
      [40, 20, 60, 22], // the thin frame of the window
    ]);
    expect(oppositeWallEdge(withWindow, placement, top, 1, range)).toBeCloseTo(240, -1);
  });

  it("follows a face that runs down the image", () => {
    const vertical = image(100, 100, [[20, 5, 44, 95]]);
    const left = { a: { x: 200, y: 100 }, b: { x: 200, y: 900 } };
    // Seen from a to b (downwards) the normal points to the left, so the wall is on side -1.
    expect(oppositeWallEdge(vertical, placement, left, -1, range)).toBeCloseTo(240, -1);
  });

  it("reads a transparent pixel as no wall", () => {
    const clear = { width: 100, height: 100, data: new Uint8ClampedArray(100 * 100 * 4) };
    expect(oppositeWallEdge(clear, placement, top, 1, range)).toBeNull();
  });
});

describe("inkRuns", () => {
  it("lists where the dark stretches along a line are, in mm from its start", () => {
    const grid = image(100, 10, [
      [10, 0, 20, 10],
      [50, 0, 52, 10],
    ]);
    const runs = inkRuns(grid, placement, { x: 0, y: 50 }, { x: 1, y: 0 }, 10, 100);
    expect(runs).toEqual([
      { fromMm: 100, toMm: 200 },
      { fromMm: 500, toMm: 520 },
    ]);
  });
});
