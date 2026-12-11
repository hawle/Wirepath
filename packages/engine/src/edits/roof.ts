import { DEFAULT_ROOF, levelRoof, unlockedRoof } from "../roof.ts";
import { Roof, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, requireTopLevel, type EditHandlers } from "./common.ts";

function withRoof(plan: Plan, levelId: string, roof: Roof): Plan {
  return { ...plan, levels: plan.levels.map((l) => (l.id === levelId ? { ...l, roof } : l)) };
}

/** The top Level's saved roof, or the default one: what an edit of its values starts from. */
const savedRoof = (level: Plan["levels"][number]): Roof => level.roof ?? DEFAULT_ROOF;

export const roofEdits = {
  /**
   * Change the top Level's roof: its kind, pitch and Knee wall height (what is not named stays).
   * A top Level with no saved roof starts from the default one. The Eave faces have their own
   * edits and stay as they are: Locked, or proposed.
   */
  setRoof(
    plan: Plan,
    {
      levelId,
      changes,
    }: { levelId: string; changes: Partial<Pick<Roof, "kind" | "pitchDegrees" | "kneeWallMm">> },
  ): Plan {
    const level = requireTopLevel(plan, levelId);
    const parsed = Roof.safeParse({ ...savedRoof(level), ...changes });
    if (!parsed.success) throw new EditError(`invalid roof: ${formatIssues(parsed.error).join("; ")}`);
    return withRoof(plan, levelId, parsed.data);
  },

  /**
   * Pick a Wall face of the top Level as an Eave face, or unpick it. Either locks the Eave faces:
   * they become the current ones (proposed or Locked) with this face added or removed, and wall
   * edits no longer change them. Deleting the face drops it from the list again (see
   * `deleteWallFaces`).
   */
  setEaveFace(plan: Plan, { faceId, eave }: { faceId: string; eave: boolean }): Plan {
    const face = plan.wallFaces.find((f) => f.id === faceId);
    if (face === undefined) throw new EditError(`Wall face ${faceId} does not exist`);
    const level = requireTopLevel(plan, face.levelId);
    const current = levelRoof(plan, level.id);
    const ids = current?.eaveWallFaceIds ?? [];
    if (current?.eavesLocked === true && ids.includes(faceId) === eave) return plan;
    const eaveWallFaceIds = eave
      ? [...ids.filter((id) => id !== faceId), faceId]
      : ids.filter((id) => id !== faceId);
    return withRoof(plan, level.id, { ...savedRoof(level), eaveWallFaceIds });
  },

  /**
   * Lock the top Level's Eave faces as the given Wall faces of it (in that order), or with null
   * unlock them: the tool proposes them again from the walls.
   */
  setEaveFaces(
    plan: Plan,
    { levelId, faceIds }: { levelId: string; faceIds: readonly string[] | null },
  ): Plan {
    const level = requireTopLevel(plan, levelId);
    if (faceIds === null) {
      if (level.roof?.eaveWallFaceIds === undefined) return plan;
      return withRoof(plan, levelId, unlockedRoof(level.roof));
    }
    for (const id of faceIds) {
      if (!plan.wallFaces.some((f) => f.id === id && f.levelId === levelId)) {
        throw new EditError(`Wall face ${id} is not a Wall face of ${level.name}`);
      }
    }
    const eaveWallFaceIds = [...new Set(faceIds)];
    const locked = level.roof?.eaveWallFaceIds;
    if (locked?.length === eaveWallFaceIds.length && locked.every((id, i) => id === eaveWallFaceIds[i])) {
      return plan;
    }
    return withRoof(plan, levelId, { ...savedRoof(level), eaveWallFaceIds });
  },
} satisfies EditHandlers;
