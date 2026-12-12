import type { Warning } from "../derived.ts";
import { topLevel } from "../levels.ts";
import { levelRoof } from "../roof.ts";
import type { Plan } from "../schema.ts";

/**
 * A gable roof comes down at its Eave faces, so one with none cannot say how much headroom the
 * attic has. Raised for the top Level when its gable roof has no Eave face (the user cleared the
 * Locked ones, or the walls give the Proposal none) while it has Wall faces; its object is the Level.
 */
export function roofNoEaves(plan: Plan): Warning[] {
  const level = topLevel(plan);
  if (level === undefined) return [];
  const roof = levelRoof(plan, level.id);
  if (roof === null || roof.kind !== "gable" || roof.eaveWallFaceIds.length > 0) return [];
  if (!plan.wallFaces.some((f) => f.levelId === level.id)) return [];
  return [
    {
      ruleId: "roof-no-eaves",
      severity: "warning" as const,
      objectIds: [level.id],
      message: "Roof has no eaves",
    },
  ];
}
