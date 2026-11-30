import { describe, expect, it } from "vitest";
import { faceAt } from "./hitTest.ts";

const faces = [
  { id: "wall-face-1", levelId: "level-1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
  { id: "wall-face-2", levelId: "level-1", a: { x: 0, y: 200 }, b: { x: 4000, y: 200 } },
  { id: "wall-face-3", levelId: "level-2", a: { x: 0, y: 50 }, b: { x: 4000, y: 50 } },
];

describe("hit-testing Wall faces", () => {
  it("finds the nearest face of the Level within the radius", () => {
    expect(faceAt(faces, "level-1", { x: 2000, y: 60 }, 80)).toBe("wall-face-1");
    expect(faceAt(faces, "level-1", { x: 2000, y: 150 }, 80)).toBe("wall-face-2");
  });

  it("finds nothing beyond the radius or past a face's ends", () => {
    expect(faceAt(faces, "level-1", { x: 2000, y: 100 }, 80)).toBeNull();
    expect(faceAt(faces, "level-1", { x: 4200, y: 0 }, 80)).toBeNull();
  });
});
