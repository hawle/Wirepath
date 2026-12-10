import type { CableTypeTotal, ConduitTotal, DrillRow, Plan } from "@wirepath/engine";
import { t } from "../messages/t.ts";

/** A piece's length or part of it, in metres to 0.1: "6.8". */
export const tenths = (mm: number): string => (Math.round(mm / 100) / 10).toFixed(1);

/** Whole metres: "106 m". */
export const metres = (m: number): string => t("bom.metres", { m });

/** The buy hint from a type's sold length: "1 × 100 m ring + 6 m cut", "9 m cut". */
export function buyHint(type: Pick<CableTypeTotal, "rings" | "cutM" | "soldLengthM">): string {
  const { rings, cutM: cut, soldLengthM: sold } = type;
  if (rings === 0) return t("bom.cable.cut", { cut });
  return cut === 0 ? t("bom.cable.ring", { rings, sold }) : t("bom.cable.ringCut", { rings, sold, cut });
}

/** "19 sticks of 3 m", "1 stick of 3 m". */
export const sticksText = (type: Pick<ConduitTotal, "sticks" | "soldLengthM">): string =>
  t(type.sticks === 1 ? "bom.conduit.sticks" : "bom.conduit.sticksMany", {
    sticks: type.sticks,
    sold: type.soldLengthM,
  });

/** "Ø 35 drill", or the no-size text for a hole with no Conduit through it. */
export const drillText = (row: Pick<DrillRow, "drillMm">): string =>
  row.drillMm === null ? t("bom.drills.noSize") : t("bom.drills.drill", { mm: row.drillMm });

/** Each Circuit's code by id: "L1", "S3". */
export const circuitLabels = (plan: Plan): ReadonlyMap<string, string> =>
  new Map(plan.circuits.map((c) => [c.id, c.label]));
