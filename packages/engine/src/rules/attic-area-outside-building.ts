import { buildingFootprint } from "../building.ts";
import type { Warning } from "../derived.ts";
import { ringWithin, type Ring } from "../geometry.ts";
import type { Plan } from "../schema.ts";

/**
 * An Attic area must lie under the roof: part of it outside the building (rooms and paired Wall
 * bands of its Level) is a Warning, one per area, naming the area. A Level with no building yet
 * has nothing to be outside of, so raises none.
 */
export function atticAreaOutsideBuilding(plan: Plan): Warning[] {
  const footprints = new Map<string, Ring[]>();
  return plan.atticAreas.flatMap((area) => {
    if (!footprints.has(area.levelId)) footprints.set(area.levelId, buildingFootprint(plan, area.levelId));
    const footprint = footprints.get(area.levelId)!;
    if (footprint.length === 0 || ringWithin(area.polygon, footprint)) return [];
    return [
      {
        ruleId: "attic-area-outside-building",
        severity: "warning" as const,
        objectIds: [area.id],
        message: "Attic area outside the building",
      },
    ];
  });
}
