import type { Plan } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { faceMove } from "./faceMove.ts";

type Face = Plan["wallFaces"][number];
const face = (id: string, ax: number, ay: number, bx: number, by: number): Face => ({
  id,
  levelId: "level-1",
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
});

// wall-face-1 runs along y = 0 (its normal is +y); wall-face-2 is a parallel line at y = 1500;
// wall-face-3 joins wall-face-1's end and moves with it.
const moved = face("wall-face-1", 0, 0, 4000, 0);
const faces = [moved, face("wall-face-2", 6000, 1500, 9000, 1500), face("wall-face-3", 4000, 0, 4000, 3000)];
const grab = { x: 2000, y: 0 };
// 0.1 px per mm: the snap radius of 10 px is 100 mm.
const view = { scale: 0.1, alt: false };

const at = (x: number, y: number, options = view) =>
  faceMove({ x, y }, { face: moved, grab, faces, levelId: "level-1" }, options);

describe("dragging a face by its midpoint", () => {
  it("moves only across the face: the pointer's movement along it is dropped", () => {
    const across = at(2000, 734);
    const slid = at(5300, 734);
    expect(across.distanceMm).toBe(730);
    expect(slid.distanceMm).toBe(730);
    // The midpoint stays on the normal through where it was.
    expect(slid.mid).toEqual({ x: 2000, y: 730 });
  });

  it("goes in 1 cm steps when nothing is near", () => {
    expect(at(2000, -1234).distanceMm).toBe(-1230);
    expect(at(2000, 736).distanceMm).toBe(740);
    expect(at(2000, 736).snap.kind).toBeNull();
  });

  it("snaps to the line of another face within reach, even beyond its ends", () => {
    const near = at(2000, 1460);
    expect(near.distanceMm).toBe(1500);
    expect(near.snap.kind).toBe("extension");
  });

  it("lines up with a corner that does not move", () => {
    // wall-face-3's far end (4000, 3000) stays put.
    const aligned = at(2600, 2960);
    expect(aligned.distanceMm).toBe(3000);
    expect(aligned.snap.kind).toBe("alignment");
  });

  it("with Alt held, takes the pointer to the millimetre and snaps to nothing", () => {
    const free = at(2000, 1463, { scale: 0.1, alt: true });
    expect(free.distanceMm).toBe(1463);
    expect(free.snap.kind).toBeNull();
  });

  it("works across a slanted face", () => {
    const slanted = face("wall-face-9", 0, 0, 3000, 4000);
    // The normal of a 3-4-5 face from a to b is (-0.8, 0.6).
    const result = faceMove(
      { x: 1500 - 800 + 300, y: 2000 + 600 + 400 },
      { face: slanted, grab: { x: 1500, y: 2000 }, faces: [slanted], levelId: "level-1" },
      view,
    );
    expect(result.distanceMm).toBe(1000);
  });
});
