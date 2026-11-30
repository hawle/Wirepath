import { describe, expect, it } from "vitest";
import { applyEdit, derive, type Plan } from "../src/index.ts";
import { openMilestone1Sample } from "./helpers.ts";

/** The Milestone 1 sample's Underlay (no check measurement; the shipped sample has one) is 23.33 mm per pixel; a vertical edge of 100 px is 2333 mm long. */
const checkedWith = async (realLengthMm: number): Promise<Plan> => {
  const plan = (await openMilestone1Sample()).plan;
  return applyEdit(plan, {
    type: "setCheckMeasurement",
    levelId: "level-1",
    measurement: { pointA: { x: 50, y: 20 }, pointB: { x: 50, y: 120 }, realLengthMm },
  });
};
const warningsOf = (plan: Plan) => derive(plan).warnings.filter((w) => w.ruleId === "check-measurement-off");

describe("Warning: check measurement over 2% off", () => {
  it("is not raised without a check measurement or when it is within 2%", async () => {
    const plan = (await openMilestone1Sample()).plan;
    expect(warningsOf(plan)).toEqual([]);
    expect(warningsOf(await checkedWith(2333))).toEqual([]);
    // 2333 against 2360 is 1.15% off, against 2300 it is 1.43%.
    expect(warningsOf(await checkedWith(2360))).toEqual([]);
    expect(warningsOf(await checkedWith(2300))).toEqual([]);
  });

  it("is raised beyond 2%, naming the Underlay and the percentage", async () => {
    // 2333 mm measured against 2200 mm real is 6.1 % off.
    const warnings = warningsOf(await checkedWith(2200));

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      severity: "warning",
      objectIds: ["underlay:level-1"],
      params: { percent: 6.1 },
      message: "Check measurement is 6.1 % off",
    });
  });

  it("clears when the check measurement is removed or the Underlay recalibrated to match", async () => {
    const off = await checkedWith(2200);
    const removed = applyEdit(off, { type: "setCheckMeasurement", levelId: "level-1", measurement: null });
    expect(warningsOf(removed)).toEqual([]);

    // Calibrating the 630 px edge to 14 m instead of 14.7 m makes 100 px 2222 mm: 1.0% off 2200.
    const fixed = applyEdit(off, {
      type: "calibrateUnderlay",
      levelId: "level-1",
      calibration: { pointA: { x: 148, y: 165 }, pointB: { x: 778, y: 165 }, realLengthMm: 14000 },
      scalePlan: false,
    });
    expect(warningsOf(fixed)).toEqual([]);
  });
});
