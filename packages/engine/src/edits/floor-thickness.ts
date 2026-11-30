import { levelsByElevation } from "../levels.ts";
import { Level, type Plan } from "../schema.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

/** A Level's Floor thickness (null for the ground Level) and, on the top Level, the Attic floor thickness. */
export interface FloorThicknesses {
  /** Elevation minus the Level below's elevation plus its ceiling height; null on the ground Level. */
  floorMm: number | null;
  /** Attic cable plane minus ceiling height; null unless this is the top Level. */
  atticFloorMm: number | null;
}

/**
 * The derived Floor thickness of a Level (the build-up between the Level below's ceiling and this
 * floor; null for the ground Level) and Attic floor thickness (the top Level's ceiling to the
 * attic cable plane; null for any other Level). Neither is stored.
 */
export function floorThicknesses(plan: Plan, levelId: string): FloorThicknesses {
  const levels = levelsByElevation(plan);
  const index = levels.findIndex((l) => l.id === levelId);
  if (index < 0) throw new EditError(`no Level ${levelId}`);
  const level = levels[index]!;
  const below = levels[index - 1];
  return {
    floorMm: below === undefined ? null : level.elevationMm - (below.elevationMm + below.ceilingHeightMm),
    atticFloorMm: index === levels.length - 1 ? level.atticCablePlaneMm - level.ceilingHeightMm : null,
  };
}

function requireWholeMm(mm: number) {
  if (!Number.isInteger(mm)) throw new EditError("a thickness is whole millimetres");
}

export const floorThicknessEdits = {
  /**
   * Set a Level's Floor thickness: the Level and every Level above it move by the difference, so
   * the other floors keep their thickness. Their attic cable planes, roofs and contents are
   * measured from the Level's floor and move with it. The ground Level has none to set. Zero or
   * negative is allowed (there is simply no slab), as long as the Levels stay valid.
   */
  setFloorThickness(plan: Plan, { levelId, thicknessMm }: { levelId: string; thicknessMm: number }): Plan {
    const target = requireLevel(plan, levelId);
    requireWholeMm(thicknessMm);
    const current = floorThicknesses(plan, levelId).floorMm;
    if (current === null) throw new EditError("the ground Level has no Floor thickness");
    const delta = thicknessMm - current;
    // By position in the Level order, not by elevation: a Level at the same elevation but below the
    // target in that order stays put.
    const moving = new Set(
      levelsByElevation(plan)
        .slice(levelsByElevation(plan).indexOf(target))
        .map((l) => l.id),
    );
    const levels = plan.levels.map((l) => {
      if (!moving.has(l.id)) return l;
      const moved = { ...l, elevationMm: l.elevationMm + delta };
      if (!Level.safeParse(moved).success) throw new EditError(`${l.id} cannot move by ${delta} mm`);
      return moved;
    });
    return { ...plan, levels };
  },

  /**
   * Set the Attic floor thickness of the top Level: the attic cable plane moves, and the Attic
   * areas and the roof with it.
   */
  setAtticFloorThickness(
    plan: Plan,
    { levelId, thicknessMm }: { levelId: string; thicknessMm: number },
  ): Plan {
    const level = requireLevel(plan, levelId);
    requireWholeMm(thicknessMm);
    if (floorThicknesses(plan, levelId).atticFloorMm === null) {
      throw new EditError("only the top Level has an Attic floor thickness");
    }
    const parsed = Level.safeParse({ ...level, atticCablePlaneMm: level.ceilingHeightMm + thicknessMm });
    if (!parsed.success) throw new EditError("the attic cable plane must stay above the floor");
    return { ...plan, levels: plan.levels.map((l) => (l === level ? parsed.data : l)) };
  },
} satisfies EditHandlers;
