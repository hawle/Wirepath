import type { Warning } from "../derived.ts";
import type { Plan } from "../schema.ts";

/**
 * A gable roof comes down at its Eave faces, so one with none cannot say how much headroom the
 * attic has. Raised for a Level with a gable roof and Wall faces but no Eave face; its object is the Level.
 */
export function roofNoEaves(plan: Plan): Warning[] {
  return plan.levels.flatMap((level) => {
    const roof = level.roof;
    if (roof === undefined || roof.kind !== "gable" || roof.eaveWallFaceIds.length > 0) return [];
    if (!plan.wallFaces.some((f) => f.levelId === level.id)) return [];
    return [
      {
        ruleId: "roof-no-eaves",
        severity: "warning" as const,
        objectIds: [level.id],
        message: "Roof has no eaves",
      },
    ];
  });
}
