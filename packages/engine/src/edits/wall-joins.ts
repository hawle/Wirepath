import type { Plan } from "../schema.ts";
import { wallJoinAt } from "../wall-joins.ts";
import { requireLevel, type EditHandlers } from "./common.ts";
import { moveLevelPoints } from "./points.ts";
import { wallFaceEdits } from "./wall-faces.ts";

type Pt = { x: number; y: number };

export const wallJoinEdits = {
  /**
   * Close the joints at these points of a Level, one after the other (see wall-joins.ts): where a
   * Wall ends at another, the face ends at the joint move to its corner points or onto the other
   * Wall's face, and a face is added across each thickness step. Openings and wall devices stay
   * where they were along their faces; the Walls pair again and the rooms re-trace. The Wall
   * face tool adds it to every Wall pair it draws, the Select tool to every corner drag; a point
   * with nothing to close leaves the Plan as it is.
   */
  joinWalls(plan: Plan, { levelId, at }: { levelId: string; at: Pt[] }): Plan {
    requireLevel(plan, levelId);
    let next = plan;
    for (const point of at) {
      const join = wallJoinAt(next, levelId, point);
      if (join.ends.size > 0) {
        next = moveLevelPoints(next, levelId, (_, faceEnd) =>
          faceEnd === undefined ? null : (join.ends.get(`${faceEnd.faceId}:${faceEnd.end}`) ?? null),
        );
      }
      if (join.steps.length > 0) next = wallFaceEdits.addWallFaces(next, { levelId, faces: [...join.steps] });
    }
    return next;
  },
} satisfies EditHandlers;
