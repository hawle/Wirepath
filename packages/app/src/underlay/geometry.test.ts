import { createMemoryFolder, createProject, createProjectFromSample } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import {
  endpointAt,
  imageBounds,
  imageToPlan,
  levelHasContent,
  percentOff,
  placementOf,
  planToImage,
  provisionalPlacement,
} from "./geometry.ts";

describe("Underlay placement", () => {
  it("maps the sample's image pixels to plan mm: calibration point A is the plan origin", async () => {
    const sample = (await createProjectFromSample(createMemoryFolder())).plan;
    const placement = placementOf(sample.underlays[0]!);

    // 5.5 m over the 239 px from A (541, 480) to B (780, 480).
    expect(placement.mmPerPx).toBeCloseTo(23.0126, 3);
    const a = imageToPlan(placement, { x: 541, y: 480 });
    expect([Math.round(a.x) + 0, Math.round(a.y) + 0]).toEqual([0, 0]);
    const b = imageToPlan(placement, { x: 780, y: 480 });
    expect([Math.round(b.x), Math.round(b.y)]).toEqual([5500, 0]);
  });

  it("maps a plan point back to its pixel", () => {
    const placement = { offset: { x: -1000, y: 500 }, mmPerPx: 20 };
    expect(planToImage(placement, { x: 0, y: 900 })).toEqual({ x: 50, y: 20 });
    expect(imageToPlan(placement, { x: 50, y: 20 })).toEqual({ x: 0, y: 900 });
  });

  it("shows an uncalibrated image 10 m wide from the origin", () => {
    const placement = provisionalPlacement(800);
    expect(imageBounds(placement, 800, 600)).toEqual({ minX: 0, minY: 0, maxX: 10000, maxY: 7500 });
  });
});

describe("percentOff", () => {
  it("is the difference over the real length", () => {
    expect(percentOff(2333, 2200)).toBeCloseTo(6.05, 2);
    expect(percentOff(1980, 2000)).toBeCloseTo(1, 5);
  });
});

describe("levelHasContent", () => {
  it("is true for the sample Level and false for a bare one", async () => {
    const sample = (await createProjectFromSample(createMemoryFolder())).plan;
    expect(levelHasContent(sample, "level-1")).toBe(true);

    const bare = await createProject(createMemoryFolder(), { name: "Empty" });
    bare.addLevel({ name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 });
    expect(levelHasContent(bare.plan, "level-1")).toBe(false);
  });
});

describe("endpointAt", () => {
  const edge = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 } };
  it("finds the end near a point, and none when it is far from both", () => {
    expect(endpointAt(edge, { x: 3, y: 2 }, 5)).toBe("a");
    expect(endpointAt(edge, { x: 98, y: -1 }, 5)).toBe("b");
    expect(endpointAt(edge, { x: 50, y: 0 }, 5)).toBeNull();
  });
});
