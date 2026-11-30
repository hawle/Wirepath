import { describe, expect, it } from "vitest";
import type { Placement } from "./geometry.ts";
import type { PixelGrid } from "./wallEdges.ts";
import { findWallGaps, gapEdges } from "./wallGaps.ts";

/** A white RGBA image of `width` x `height` pixels with black ink wherever `ink` says so. */
function drawn(width: number, height: number, ink: (x: number, y: number) => boolean): PixelGrid {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (ink(x, y)) data.set([0, 0, 0, 255], (y * width + x) * 4);
  return { width, height, data };
}

/** 10 mm per pixel, image corner at the plan origin. */
const placement: Placement = { offset: { x: 0, y: 0 }, mmPerPx: 10 };
/** A horizontal face along the wall line at y = 200 mm (pixel row 20), from x = 0 to 1500 mm. */
const face = { a: { x: 0, y: 200 }, b: { x: 1500, y: 200 } };

describe("findWallGaps", () => {
  // A wall drawn as a 2 px line along rows 19-20, 150 px (1500 mm) wide, with a break from pixel 40
  // to 90 (400..910 mm).
  const line = drawn(150, 40, (x, y) => (y === 19 || y === 20) && (x < 40 || x > 90));

  it("finds the opening drawn as a break in the wall line", () => {
    expect(findWallGaps(line, placement, face)).toEqual([{ fromMm: 400, toMm: 910 }]);
  });

  it("finds several gaps, in order along the face", () => {
    const two = drawn(
      150,
      40,
      (x, y) => (y === 19 || y === 20) && (x < 20 || (x > 60 && x < 100) || x > 140),
    );
    expect(findWallGaps(two, placement, face)).toEqual([
      { fromMm: 200, toMm: 610 },
      { fromMm: 1000, toMm: 1410 },
    ]);
  });

  it("finds the gap in a thick filled wall when the face is on its edge", () => {
    // A 6 px thick wall, rows 20-25, face traced on its top edge (row 20).
    const thick = drawn(150, 40, (x, y) => y >= 20 && y <= 25 && (x < 30 || x > 85));
    expect(findWallGaps(thick, placement, face)).toEqual([{ fromMm: 300, toMm: 860 }]);
  });

  it("follows a face that does not run along an image axis", () => {
    // A vertical wall at pixel column 50 (x = 500 mm) with a break from row 10 to 64.
    const vertical = drawn(100, 150, (x, y) => (x === 49 || x === 50) && (y < 10 || y > 64));
    const along = { a: { x: 500, y: 0 }, b: { x: 500, y: 1490 } };
    expect(findWallGaps(vertical, placement, along)).toEqual([{ fromMm: 100, toMm: 650 }]);
  });

  it("ignores breaks shorter than a door or window, such as a speck or a dashed line", () => {
    const speckled = drawn(150, 40, (x, y) => (y === 19 || y === 20) && x !== 30 && x !== 31);
    expect(findWallGaps(speckled, placement, face)).toEqual([]);
    // The same break is a gap once the minimum is lowered.
    expect(findWallGaps(speckled, placement, face, { minGapMm: 10 })).toEqual([{ fromMm: 300, toMm: 320 }]);
  });

  it("ignores the ends of the wall: a stretch with no ink up to the face end is not a gap", () => {
    const short = drawn(150, 40, (x, y) => (y === 19 || y === 20) && x >= 30 && x < 110);
    expect(findWallGaps(short, placement, face)).toEqual([]);
  });

  it("finds nothing along a solid wall, a blank image or a face off the image", () => {
    expect(
      findWallGaps(
        drawn(150, 40, (_x, y) => y === 19 || y === 20),
        placement,
        face,
      ),
    ).toEqual([]);
    expect(
      findWallGaps(
        drawn(150, 40, () => false),
        placement,
        face,
      ),
    ).toEqual([]);
    const off = { a: { x: 0, y: 5000 }, b: { x: 1500, y: 5000 } };
    expect(findWallGaps(line, placement, off)).toEqual([]);
  });

  it("does not treat the part of a face beyond the image as a gap", () => {
    // The wall line ends at the image edge; the face goes on past it.
    const beyond = { a: { x: 0, y: 200 }, b: { x: 2200, y: 200 } };
    expect(findWallGaps(line, placement, beyond)).toEqual([{ fromMm: 400, toMm: 910 }]);
  });

  it("uses the placement: an offset image and a different scale", () => {
    const moved: Placement = { offset: { x: 1000, y: 500 }, mmPerPx: 5 };
    const there = { a: { x: 1000, y: 600 }, b: { x: 1750, y: 600 } };
    // Row 20 at 5 mm per pixel is 100 mm below the offset; the break is pixels 40..90 -> 200..455 mm.
    expect(findWallGaps(line, moved, there, { minGapMm: 200 })).toEqual([{ fromMm: 200, toMm: 455 }]);
  });
});

describe("gapEdges", () => {
  it("lists both edges of every gap, for the jamb snap", () => {
    expect(
      gapEdges([
        { fromMm: 200, toMm: 610 },
        { fromMm: 1000, toMm: 1410 },
      ]),
    ).toEqual([200, 610, 1000, 1410]);
  });
});
