import { nextId } from "../ids.ts";
import { ATTIC_CABLE_PLANE_ABOVE_CEILING_MM, Level, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { removeObjects } from "../references.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

/** A Level to add; its attic cable plane defaults to 250 mm above its ceiling. */
export type NewLevel = Omit<Level, "id" | "atticCablePlaneMm"> & { atticCablePlaneMm?: number };

/** The Level with the highest elevation: the one the roof and the attic belong to. */
function topLevel(levels: readonly Level[]): Level | undefined {
  return levels.reduce<Level | undefined>(
    (top, l) => (top === undefined || l.elevationMm > top.elevationMm ? l : top),
    undefined,
  );
}

/**
 * The roof and the Attic areas belong to the top Level. When another Level becomes the top one,
 * they move up to it: the roof keeps the user's kind, pitch and Knee wall height, and its Eave
 * faces are proposed afresh from the new top Level's walls (the old ones were faces of another
 * Level, so a lock on them goes too).
 */
function moveAtticUp(plan: Plan, levels: Level[], from: Level, to: Level): Plan {
  const atticAreas = plan.atticAreas.some((a) => a.levelId === from.id)
    ? plan.atticAreas.map((a) => (a.levelId === from.id ? { ...a, levelId: to.id } : a))
    : plan.atticAreas;
  if (from.roof === undefined) return { ...plan, levels, atticAreas };
  return {
    ...plan,
    atticAreas,
    levels: levels.map((l) => {
      if (l.id === from.id) return withoutRoof(l);
      if (l.id !== to.id) return l;
      const { eaveWallFaceIds: _theirs, ...roof } = from.roof!;
      return { ...l, roof: to.roof ?? roof };
    }),
  };
}

function withoutRoof({ roof: _roof, ...level }: Level): Level {
  return level;
}

export const levelEdits = {
  /** Add a Level with its Outdoor Space. The Level gets the next never-reused `level-<n>` ID. */
  addLevel(plan: Plan, { level }: { level: NewLevel }): Plan {
    const counters = { ...plan.counters };
    const id = nextId(counters, "level");
    const parsed = Level.safeParse({
      ...level,
      id,
      atticCablePlaneMm:
        level.atticCablePlaneMm ?? level.ceilingHeightMm + ATTIC_CABLE_PLANE_ABOVE_CEILING_MM,
    });
    if (!parsed.success) throw new EditError(`invalid Level: ${formatIssues(parsed.error).join("; ")}`);
    // A new Level has no Wall faces yet, so none can be an Eave face.
    if ((parsed.data.roof?.eaveWallFaceIds?.length ?? 0) > 0) {
      throw new EditError("a new Level has no Wall faces to mark as Eave faces");
    }
    const outdoor = {
      id: nextId(counters, "space"),
      levelId: id,
      kind: "outdoor",
      roomType: "outdoor",
      name: "Outdoor",
    } as const;
    const added: Plan = {
      ...plan,
      counters,
      levels: [...plan.levels, parsed.data],
      spaces: [...plan.spaces, outdoor],
    };
    const top = topLevel(plan.levels);
    if (top === undefined || parsed.data.elevationMm <= top.elevationMm) return added;
    return moveAtticUp(added, added.levels, top, parsed.data);
  },

  /**
   * Change a Level's name, elevation, ceiling height or attic cable plane height; what is not
   * named stays. When the new elevation makes another Level the top one, the roof and the Attic
   * areas move up to it, as when a Level is added above.
   */
  updateLevel(
    plan: Plan,
    {
      levelId,
      changes,
    }: {
      levelId: string;
      changes: Partial<Pick<Level, "name" | "elevationMm" | "ceilingHeightMm" | "atticCablePlaneMm">>;
    },
  ): Plan {
    const old = requireLevel(plan, levelId);
    const parsed = Level.safeParse({ ...old, ...changes, id: old.id });
    if (!parsed.success) throw new EditError(`invalid Level: ${formatIssues(parsed.error).join("; ")}`);
    const levels = plan.levels.map((l) => (l === old ? parsed.data : l));
    const before = topLevel(plan.levels)!;
    const after = topLevel(levels)!;
    const next = { ...plan, levels };
    return before.id === after.id ? next : moveAtticUp(next, levels, before, after);
  },

  /**
   * Remove a Level with everything on it: its Spaces (the Outdoor Space too), Underlay, Wall faces,
   * Room dividers and Attic areas, then whatever hangs off those (Openings, devices, Walls,
   * Boxes, and the Cables, Routes and Route legs that reach them). Circuits and Switched outputs
   * stay, without the removed devices.
   */
  removeLevel(plan: Plan, { levelId }: { levelId: string }): Plan {
    requireLevel(plan, levelId);
    return removeObjects(plan, "levels", [levelId]);
  },
} satisfies EditHandlers;
