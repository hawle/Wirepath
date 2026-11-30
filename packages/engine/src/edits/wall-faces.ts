import { nextId } from "../ids.ts";
import { pairWalls } from "../pairing.ts";
import { removeObjects } from "../references.ts";
import { Point, type Plan } from "../schema.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

type Pt = { x: number; y: number };

function requirePoint(p: Pt) {
  if (!Point.safeParse(p).success) throw new EditError("a Wall face's ends must be whole millimetres");
}

export const wallFaceEdits = {
  /**
   * Add Wall faces to a Level, one straight face per entry (a drawn polyline is one face per
   * segment), each with the next `wall-face-<n>` ID. The Walls are paired again around them.
   */
  addWallFaces(plan: Plan, { levelId, faces }: { levelId: string; faces: { a: Pt; b: Pt }[] }): Plan {
    requireLevel(plan, levelId);
    if (faces.length === 0) throw new EditError("no Wall faces to add");
    const counters = { ...plan.counters };
    const added = faces.map(({ a, b }) => {
      requirePoint(a);
      requirePoint(b);
      if (a.x === b.x && a.y === b.y) throw new EditError("a Wall face needs two different ends");
      return { id: nextId(counters, "wall-face"), levelId, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } };
    });
    const next = { ...plan, counters, wallFaces: [...plan.wallFaces, ...added] };
    return pairWalls(
      plan,
      next,
      added.map((f) => f.id),
    );
  },

  /**
   * Delete Wall faces with what hangs off them: their Openings and wall devices (and what reaches
   * those), and their place in the roof's Eave faces. The faces they were paired with are paired
   * again; a stretch left without a partner becomes unpaired.
   */
  deleteWallFaces(plan: Plan, { faceIds }: { faceIds: string[] }): Plan {
    if (faceIds.length === 0) throw new EditError("no Wall faces to delete");
    for (const id of faceIds) {
      if (!plan.wallFaces.some((f) => f.id === id)) throw new EditError(`Wall face ${id} does not exist`);
    }
    return pairWalls(plan, removeObjects(plan, "wallFaces", faceIds), faceIds);
  },
} satisfies EditHandlers;
