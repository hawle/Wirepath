import {
  applyEdit,
  createMemoryFolder,
  createProjectFromSample,
  headroomAt,
  headroomBand,
  type Plan,
} from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import type { Point } from "../view/matrix.ts";
import { headroomShading, type HeadroomShading } from "./headroomShading.ts";

let sample: Plan;
beforeAll(async () => {
  sample = (await createProjectFromSample(createMemoryFolder())).plan;
});

const levelId = "level-1";
const setRoof = (
  plan: Plan,
  changes: { kind?: "gable" | "flat"; pitchDegrees?: number; kneeWallMm?: number },
) => applyEdit(plan, { type: "setRoof", levelId, changes });

function inside(polygon: readonly Point[], p: Point): boolean {
  let in_ = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) in_ = !in_;
  }
  return in_;
}

/** The band a shading says a point is in, the way it is drawn: by distance to the Eave faces. */
function drawnBand(shading: Extract<HeadroomShading, { kind: "eaves" }>, p: Point) {
  const d = Math.min(
    ...shading.eaves.map((f) => {
      const dx = f.b.x - f.a.x;
      const dy = f.b.y - f.a.y;
      const t = Math.max(0, Math.min(1, ((p.x - f.a.x) * dx + (p.y - f.a.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(p.x - (f.a.x + t * dx), p.y - (f.a.y + t * dy));
    }),
  );
  if (d < shading.noAccessRadiusMm) return "none";
  return d < shading.crawlRadiusMm ? "crawl" : "walk";
}

describe("headroomShading", () => {
  it("draws the same three bands as headroomAt gives, for a gable roof", () => {
    // The sample's roof is 40 degrees with a 600 mm Knee wall (no band below 0.5 m at all). Set it
    // to 25 degrees and 300 mm to see all three bands: below 0.5 m up to 429 mm from an eave,
    // below 1.2 m up to 1930 mm.
    const gentle = setRoof(sample, { pitchDegrees: 25, kneeWallMm: 300 });
    const shading = headroomShading(gentle, levelId)!;
    expect(shading.kind).toBe("eaves");
    if (shading.kind !== "eaves") return;
    expect(shading.noAccessRadiusMm).toBeCloseTo(428.9, 0);
    expect(shading.crawlRadiusMm).toBeCloseTo(1930.1, 0);

    let checked = 0;
    const seen = new Set<string>();
    for (let x = shading.bounds.minX; x <= shading.bounds.maxX; x += 137) {
      for (let y = shading.bounds.minY; y <= shading.bounds.maxY; y += 137) {
        const p = { x, y };
        if (!shading.footprint.some((poly) => inside(poly, p))) continue;
        const expected = headroomBand(headroomAt(gentle, levelId, p)!);
        expect(drawnBand(shading, p)).toBe(expected);
        seen.add(expected);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500);
    expect([...seen].sort()).toEqual(["crawl", "none", "walk"]);
  });

  it("covers the rooms and Wall bands of the Level", () => {
    const shading = headroomShading(sample, levelId)!;
    expect(shading.footprint.length).toBe(
      sample.spaces.filter((s) => s.levelId === levelId && s.kind !== "outdoor").length +
        sample.walls.filter((w) => w.faceIds.length === 2).length,
    );
    expect(shading.bounds.minX).toBeLessThanOrEqual(0);
  });

  it("is one band everywhere on a flat roof", () => {
    expect(headroomShading(setRoof(sample, { kind: "flat", kneeWallMm: 900 }), levelId)).toMatchObject({
      kind: "uniform",
      band: "crawl",
    });
    expect(headroomShading(setRoof(sample, { kind: "flat", kneeWallMm: 300 }), levelId)).toMatchObject({
      kind: "uniform",
      band: "none",
    });
    expect(headroomShading(setRoof(sample, { kind: "flat", kneeWallMm: 2000 }), levelId)).toMatchObject({
      kind: "uniform",
      band: "walk",
    });
  });

  it("has no band that starts below the knee wall height", () => {
    const high = headroomShading(setRoof(sample, { kneeWallMm: 800 }), levelId)!;
    expect(high).toMatchObject({ kind: "eaves", noAccessRadiusMm: 0 });
    const higher = headroomShading(setRoof(sample, { kneeWallMm: 1300 }), levelId)!;
    expect(higher).toMatchObject({ kind: "eaves", noAccessRadiusMm: 0, crawlRadiusMm: 0 });
  });

  it("is one band everywhere on a gable roof with no pitch", () => {
    // The 600 mm Knee wall is all the headroom there is: crawl height.
    expect(headroomShading(setRoof(sample, { pitchDegrees: 0 }), levelId)).toMatchObject({
      kind: "uniform",
      band: "crawl",
    });
  });

  it("shades a top Level with no saved roof from its proposed roof", () => {
    const { roof: _roof, ...bare } = sample.levels[0]!;
    expect(headroomShading({ ...sample, levels: [bare] }, levelId)).toMatchObject({ kind: "eaves" });
  });

  it("is null without eaves on a gable roof, or without a building", () => {
    const noEaves = sample.levels[0]!.roof!.eaveWallFaceIds!.reduce(
      (plan, faceId) => applyEdit(plan, { type: "setEaveFace", faceId, eave: false }),
      sample,
    );
    expect(headroomShading(noEaves, levelId)).toBeNull();
    expect(headroomShading({ ...sample, spaces: [], walls: [] }, levelId)).toBeNull();
  });
});
