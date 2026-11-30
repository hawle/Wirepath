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

describe("snapping a drawn point", () => {
  it("snaps to a Wall face endpoint within the radius", () => {
    expect(snapPoint({ x: 3950, y: 40 }, context())).toEqual({ point: { x: 4000, y: 0 }, kind: "endpoint" });
  });

  it("leaves the point free, on whole millimetres, when no endpoint is near", () => {
    expect(snapPoint({ x: 2500.4, y: 300.6 }, context())).toEqual({ point: { x: 2500, y: 301 }, kind: null });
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
    expect(snapPoint({ x: 530, y: 1980 }, ctx)).toEqual({ point: { x: 500, y: 2000 }, kind: "endpoint" });
  });

  it("does not snap when snapping is off", () => {
    expect(snapPoint({ x: 3950, y: 40 }, context({ off: true })).kind).toBeNull();
  });
});
