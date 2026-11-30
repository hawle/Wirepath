import { nextId } from "../ids.ts";
import { ATTIC_CABLE_PLANE_ABOVE_CEILING_MM, Level, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { removeObjects } from "../references.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

/** A Level to add; its attic cable plane defaults to 250 mm above its ceiling. */
export type NewLevel = Omit<Level, "id" | "atticCablePlaneMm"> & { atticCablePlaneMm?: number };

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
    if ((parsed.data.roof?.eaveWallFaceIds.length ?? 0) > 0) {
      throw new EditError("a new Level has no Wall faces to mark as Eave faces");
    }
    const outdoor = {
      id: nextId(counters, "space"),
      levelId: id,
      kind: "outdoor",
      roomType: "outdoor",
      name: "Outdoor",
    } as const;
    return {
      ...plan,
      counters,
      levels: [...plan.levels, parsed.data],
      spaces: [...plan.spaces, outdoor],
    };
  },

  /**
   * Remove a Level with everything on it: its Spaces (the Outdoor Space too), Underlay, Wall faces,
   * Room dividers and Attic areas, then whatever hangs off those (Openings, devices, Walls,
   * Boxes, and the Cables, Routes and Segments that reach them). Circuits and Switched outputs
   * stay, without the removed devices.
   */
  removeLevel(plan: Plan, { levelId }: { levelId: string }): Plan {
    requireLevel(plan, levelId);
    return removeObjects(plan, "levels", [levelId]);
  },
} satisfies EditHandlers;
