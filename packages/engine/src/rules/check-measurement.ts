import { underlayId } from "../derived-ids.ts";
import type { Warning } from "../derived.ts";
import { mmPerPixel } from "../edits/underlays.ts";
import type { Plan } from "../schema.ts";

/** How far the check measurement may be off the typed length before it is worth a Warning, in percent. */
const MAX_OFF_PERCENT = 2;

/** How far off (percent of the real length) an Underlay's check measurement is, or null without one. */
export function checkMeasurementOffPercent(underlay: Plan["underlays"][number]): number | null {
  const check = underlay.checkMeasurement;
  if (check === undefined) return null;
  const measured =
    Math.hypot(check.pointB.x - check.pointA.x, check.pointB.y - check.pointA.y) *
    mmPerPixel(underlay.calibration);
  return (Math.abs(measured - check.realLengthMm) / check.realLengthMm) * 100;
}

/** An Underlay whose check measurement, read with its calibration, is more than 2% off the length typed for it. */
export function checkMeasurementOff(plan: Plan): Warning[] {
  return plan.underlays.flatMap((underlay) => {
    const off = checkMeasurementOffPercent(underlay);
    if (off === null || off <= MAX_OFF_PERCENT) return [];
    const percent = Math.round(off * 10) / 10;
    return [
      {
        ruleId: "check-measurement-off",
        severity: "warning" as const,
        objectIds: [underlayId(underlay.levelId)],
        params: { percent },
        message: `Check measurement is ${percent.toFixed(1)} % off`,
      },
    ];
  });
}
