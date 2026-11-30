import { Roof, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

/** The roof a Level gets when the user first sets one: a gable at 35 degrees, 300 mm Knee wall height. */
export const DEFAULT_ROOF: Roof = { kind: "gable", pitchDegrees: 35, kneeWallMm: 300, eaveWallFaceIds: [] };

/** The Level, which must be the one with the highest elevation: the roof belongs to the top Level. */
function requireTopLevel(plan: Plan, levelId: string) {
  const level = requireLevel(plan, levelId);
  if (plan.levels.some((l) => l.elevationMm > level.elevationMm)) {
    throw new EditError(`${level.name} is not the top Level; only the top Level has a roof`);
  }
  return level;
}

function withRoof(plan: Plan, levelId: string, roof: Roof): Plan {
  return { ...plan, levels: plan.levels.map((l) => (l.id === levelId ? { ...l, roof } : l)) };
}

export const roofEdits = {
  /**
   * Change the top Level's roof: its kind, pitch and Knee wall height (what is not named stays).
   * A top Level without a roof gets the default one first. Eave faces have their own edit.
   */
  setRoof(
    plan: Plan,
    {
      levelId,
      changes,
    }: { levelId: string; changes: Partial<Pick<Roof, "kind" | "pitchDegrees" | "kneeWallMm">> },
  ): Plan {
    const level = requireTopLevel(plan, levelId);
    const parsed = Roof.safeParse({ ...(level.roof ?? DEFAULT_ROOF), ...changes });
    if (!parsed.success) throw new EditError(`invalid roof: ${formatIssues(parsed.error).join("; ")}`);
    return withRoof(plan, levelId, parsed.data);
  },

  /**
   * Mark a Wall face of the top Level as an Eave face, or unmark it. A top Level without a roof
   * gets the default one. Deleting the face drops it from the list again (see `deleteWallFaces`).
   */
  setEaveFace(plan: Plan, { faceId, eave }: { faceId: string; eave: boolean }): Plan {
    const face = plan.wallFaces.find((f) => f.id === faceId);
    if (face === undefined) throw new EditError(`Wall face ${faceId} does not exist`);
    const level = requireTopLevel(plan, face.levelId);
    const roof = level.roof ?? DEFAULT_ROOF;
    if (level.roof !== undefined && roof.eaveWallFaceIds.includes(faceId) === eave) return plan;
    const eaveWallFaceIds = eave
      ? [...roof.eaveWallFaceIds.filter((id) => id !== faceId), faceId]
      : roof.eaveWallFaceIds.filter((id) => id !== faceId);
    return withRoof(plan, level.id, { ...roof, eaveWallFaceIds });
  },
} satisfies EditHandlers;
