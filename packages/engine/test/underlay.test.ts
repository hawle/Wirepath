import { describe, expect, it } from "vitest";
import { applyEdit, EditError, wallId, withTopology } from "../src/index.ts";
import { deepFreeze, openMilestone1Sample } from "./helpers.ts";

/**
 * The Milestone 1 sample house on frozen data (the shipped sample has no Boxes or Route legs to scale):
 * its Underlay is 14.7 m over 630 px (23.33 mm per pixel), point A at (148, 165) px. Proposed once
 * first, so the RCD groups this old file lacks are not new on the edit under test.
 */
const sample = async () => {
  const project = await openMilestone1Sample();
  return { project, plan: deepFreeze(withTopology(project.plan)) };
};

/** The same 630 px edge, now said to be half as long. */
const halfLength = {
  pointA: { x: 148, y: 165 },
  pointB: { x: 778, y: 165 },
  realLengthMm: 7350,
};

describe("calibrateUnderlay: keep plan, move image", () => {
  it("changes only the Underlay: new scale, image scaled about calibration point A", async () => {
    const { plan } = await sample();
    const before = plan.underlays[0]!;

    const next = applyEdit(plan, {
      type: "calibrateUnderlay",
      levelId: "level-1",
      calibration: halfLength,
      scalePlan: false,
    });

    const { underlays: _a, ...restBefore } = plan;
    const { underlays: _b, ...restAfter } = next;
    expect(restAfter).toEqual(restBefore);
    expect(next.wallFaces).toBe(plan.wallFaces);
    const after = next.underlays[0]!;
    expect(after.calibration).toEqual(halfLength);
    expect(after.file).toBe(before.file);
    expect(after.opacity).toBe(before.opacity);
    // Pixel A (148, 165) was at plan (0, 0) and stays there: 148 * 23.33 = 3453, 165 * 23.33 = 3850,
    // so the offset (-3453, -3850) halves, give or take a rounded millimetre.
    expect(after.offset).toEqual({ x: -1726, y: -1925 });
  });

  it("refuses a Level without an Underlay and two points on the same spot", async () => {
    const { plan } = await sample();
    expect(() =>
      applyEdit(plan, {
        type: "calibrateUnderlay",
        levelId: "level-9",
        calibration: halfLength,
        scalePlan: false,
      }),
    ).toThrow(EditError);
    const dot = { ...halfLength, pointB: halfLength.pointA };
    expect(() =>
      applyEdit(plan, { type: "calibrateUnderlay", levelId: "level-1", calibration: dot, scalePlan: false }),
    ).toThrow(new EditError("calibration points A and B are at the same spot"));
  });
});

describe("calibrateUnderlay: scale plan with image", () => {
  const scaled = async () => {
    const { project, plan } = await sample();
    const next = applyEdit(plan, {
      type: "calibrateUnderlay",
      levelId: "level-1",
      calibration: halfLength,
      scalePlan: true,
    });
    return { project, plan, next };
  };
  const half = (mm: number) => Math.round(mm / 2);
  const halfPoint = (p: { x: number; y: number }) => ({ x: half(p.x), y: half(p.y) });

  it("scales the position of every plan object about the origin", async () => {
    const { plan, next } = await scaled();

    expect(next.wallFaces.map((f) => [f.a, f.b])).toEqual(
      plan.wallFaces.map((f) => [halfPoint(f.a), halfPoint(f.b)]),
    );
    expect(next.spaces.flatMap((s) => (s.kind === "outdoor" ? [] : [s.polygon]))).toEqual(
      plan.spaces.flatMap((s) =>
        s.kind === "outdoor"
          ? []
          : [
              {
                outline: s.polygon.outline.map(halfPoint),
                holes: s.polygon.holes.map((h) => h.map(halfPoint)),
              },
            ],
      ),
    );
    expect(next.atticAreas.map((a) => a.polygon)).toEqual(
      plan.atticAreas.map((a) => a.polygon.map(halfPoint)),
    );
    expect(next.openings.map((o) => [o.offsetMm, o.widthMm])).toEqual(
      plan.openings.map((o) => [half(o.offsetMm), half(o.widthMm)]),
    );
    expect(next.devices.map((d) => (d.mount === "ceiling" ? d.position : d.offsetMm))).toEqual(
      plan.devices.map((d) => (d.mount === "ceiling" ? halfPoint(d.position) : half(d.offsetMm))),
    );
    // The boxes the topology keeps (locked, so they stay where the scale put them).
    const kept = next.boxes.flatMap((b) => {
      const before = plan.boxes.find((o) => o.id === b.id);
      return before === undefined ? [] : [{ b, before }];
    });
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.map(({ b }) => [b.position.x, b.position.y])).toEqual(
      kept.map(({ before }) => [half(before.position.x), half(before.position.y)]),
    );
    // The Route legs of the Cables the topology keeps.
    const routeLegs = next.routeLegs.flatMap((s) => {
      const before = plan.routeLegs.find((o) => o.id === s.id);
      return before === undefined ? [] : [{ s, before }];
    });
    expect(routeLegs.length).toBeGreaterThan(0);
    expect(routeLegs.map(({ s }) => s.path.map((p) => [p.x, p.y]))).toEqual(
      routeLegs.map(({ before }) => before.path.map((p) => [half(p.x), half(p.y)])),
    );
    // The image moves with the plan: its offset halves too, and the scale follows the calibration.
    expect(next.underlays[0]!.offset).toEqual(halfPoint(plan.underlays[0]!.offset));
    expect(next.underlays[0]!.calibration).toEqual(halfLength);
  });

  it("never scales heights", async () => {
    const { plan, next } = await scaled();

    expect(next.levels).toEqual(plan.levels);
    expect(next.openings.map((o) => [o.heightMm, o.sillMm])).toEqual(
      plan.openings.map((o) => [o.heightMm, o.sillMm]),
    );
    expect(next.devices.map((d) => (d.mount === "ceiling" ? null : d.heightMm))).toEqual(
      plan.devices.map((d) => (d.mount === "ceiling" ? null : d.heightMm)),
    );
    for (const box of next.boxes) {
      const before = plan.boxes.find((o) => o.id === box.id);
      if (before !== undefined) expect(box.position.z).toBe(before.position.z);
    }
    for (const leg of next.routeLegs) {
      const before = plan.routeLegs.find((o) => o.id === leg.id);
      if (before !== undefined) expect(leg.path.map((p) => p.z)).toEqual(before.path.map((p) => p.z));
    }
  });

  it("leaves a valid plan with the same IDs and counters", async () => {
    const { project, plan, next } = await scaled();

    expect(next.counters).toBe(plan.counters);
    expect(next.wallFaces.map((f) => f.id)).toEqual(plan.wallFaces.map((f) => f.id));
    expect(() => project.setPlan(next)).not.toThrow();
  });

  it("scales only the Level of the Underlay", async () => {
    const { project, plan } = await sample();
    const upperId = project.addLevel({ name: "Upper", elevationMm: 3000, ceilingHeightMm: 2700 });
    const upperFace = {
      id: "wall-face-99",
      levelId: upperId,
      a: { x: 1000, y: 1000 },
      b: { x: 3000, y: 1000 },
    };
    const both = applyEdit(project.plan, {
      type: "setUnderlay",
      underlay: { ...plan.underlays[0]!, levelId: upperId, file: "upper.png" },
    });
    const twoLevels = { ...both, wallFaces: [...both.wallFaces, upperFace] };

    const next = applyEdit(twoLevels, {
      type: "calibrateUnderlay",
      levelId: "level-1",
      calibration: halfLength,
      scalePlan: true,
    });

    expect(next.wallFaces.find((f) => f.id === "wall-face-99")).toEqual(upperFace);
    expect(next.underlays.find((u) => u.levelId === upperId)).toEqual(
      twoLevels.underlays.find((u) => u.levelId === upperId),
    );
    expect(next.wallFaces.find((f) => f.id === "wall-face-1")).not.toEqual(
      twoLevels.wallFaces.find((f) => f.id === "wall-face-1"),
    );
  });

  it("scales a Wall's spans and thickness but not its height", async () => {
    const { plan } = await sample();
    const wall = {
      id: wallId(["wall-face-1"]),
      faceIds: ["wall-face-1"] as [string],
      spans: [{ fromMm: 200, toMm: 4000 }] as [{ fromMm: number; toMm: number }],
      thicknessMm: 300,
      heightMm: 2700,
      material: "brick",
      locked: true,
    };

    const next = applyEdit(
      { ...plan, walls: [wall] },
      { type: "calibrateUnderlay", levelId: "level-1", calibration: halfLength, scalePlan: true },
    );

    expect(next.walls[0]).toEqual({ ...wall, spans: [{ fromMm: 100, toMm: 2000 }], thicknessMm: 150 });
  });
});
