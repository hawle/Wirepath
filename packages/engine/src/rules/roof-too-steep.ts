import type { Warning } from "../derived.ts";
import { roofTooSteep as steepLevel } from "../roof-model.ts";
import type { Plan } from "../schema.ts";

/**
 * The 3D view draws the roof no higher than 10 m above the attic cable plane; a roof that would
 * rise higher anywhere over the building (most likely a typo in the pitch) is cut off there, and
 * this Warning says so. Raised on the top Level; the pitch is never changed.
 */
export function roofTooSteep(plan: Plan): Warning[] {
  const levelId = steepLevel(plan);
  if (levelId === null) return [];
  return [
    {
      ruleId: "roof-too-steep",
      severity: "warning" as const,
      objectIds: [levelId],
      message: "Roof too steep to draw",
    },
  ];
}
