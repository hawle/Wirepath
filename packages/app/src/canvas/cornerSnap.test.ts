import { describe, expect, it } from "vitest";
import { cornerSnap, type CornerDrag } from "./cornerSnap.ts";

/** The corner at (4000, 0) where wall-face-1 (along y = 0) meets wall-face-2 (along x = 4000). */
const faces = [
  { id: "wall-face-1", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
  { id: "wall-face-2", levelId: "level-1", a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
  { id: "wall-face-3", levelId: "level-1", a: { x: 5000, y: 500 }, b: { x: 5000, y: 2000 } },
];
const hold = { x: 4000, y: 0 };
/** 0.1 px per mm: 16 px is 160 mm, 26 px is 260 mm. */
const pointer = { scale: 0.1, alt: false };
const drag = (stuckId: string | null = null): CornerDrag => ({ faces, levelId: "level-1", hold, stuckId });

describe("sticky corner lines", () => {
  it("catches the line of a face meeting at the corner within about 16 px", () => {
    expect(cornerSnap({ x: 4500, y: 150 }, drag(), pointer)).toMatchObject({
      line: { id: "wall-face-1" },
      snap: { point: { x: 4500, y: 0 } },
    });
    expect(cornerSnap({ x: 4050, y: 1500 }, drag(), pointer).line?.id).toBe("wall-face-2");
  });

  it("does not catch a line further than that", () => {
    expect(cornerSnap({ x: 4500, y: 170 }, drag(), pointer)).toMatchObject({
      line: null,
      snap: { point: { x: 4500, y: 170 } },
    });
  });

  it("holds a caught line up to about 26 px, then lets go", () => {
    expect(cornerSnap({ x: 4500, y: 250 }, drag("wall-face-1"), pointer)).toMatchObject({
      line: { id: "wall-face-1" },
      snap: { point: { x: 4500, y: 0 } },
    });
    expect(cornerSnap({ x: 4500, y: 270 }, drag("wall-face-1"), pointer)).toMatchObject({
      line: null,
      snap: { point: { x: 4500, y: 270 } },
    });
  });

  it("scales the catch and release with the zoom", () => {
    expect(cornerSnap({ x: 4500, y: 150 }, drag(), { scale: 0.2, alt: false }).line).toBeNull();
    expect(cornerSnap({ x: 4500, y: 75 }, drag(), { scale: 0.2, alt: false }).line?.id).toBe("wall-face-1");
  });

  it("snaps along the line where another face's line crosses it", () => {
    expect(cornerSnap({ x: 4950, y: 150 }, drag(), pointer)).toMatchObject({
      line: { id: "wall-face-1" },
      snap: { point: { x: 5000, y: 0 }, kind: "extension" },
    });
  });

  it("moves freely with Alt held, sticking to nothing", () => {
    expect(cornerSnap({ x: 4500, y: 150 }, drag("wall-face-1"), { scale: 0.1, alt: true })).toMatchObject({
      line: null,
      snap: { point: { x: 4500, y: 150 }, kind: null },
    });
  });

  it("snaps freely to other corners and lines once let go", () => {
    // 28 mm from wall-face-3's end at (5000, 500).
    expect(cornerSnap({ x: 4980, y: 520 }, drag(), pointer)).toMatchObject({
      line: null,
      snap: { point: { x: 5000, y: 500 }, kind: "endpoint" },
    });
    // Level with the end of wall-face-2 that stays, at (4000, 3000).
    expect(cornerSnap({ x: 4600, y: 2950 }, drag(), pointer).snap).toMatchObject({
      point: { x: 4600, y: 3000 },
      kind: "alignment",
    });
  });
});
