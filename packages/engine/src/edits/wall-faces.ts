import { nextId } from "../ids.ts";
import { assignDeviceSpaces } from "../devices.ts";
import { pairWalls } from "../pairing.ts";
import { removeObjects } from "../references.ts";
import { JOIN_TOLERANCE_MM, retraceRooms } from "../rooms.ts";
import { Point, type Plan } from "../schema.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

/** The reason `addWallFaces` gives when `refuseOnFaces` stops it; the app shows its own words for it. */
export const FACES_ON_FACES = "the new faces lie on existing Wall faces";

type Pt = { x: number; y: number };

function requirePoint(p: Pt) {
  if (!Point.safeParse(p).success) throw new EditError("a Wall face's ends must be whole millimetres");
}

/** Whether `face` runs along `other` for more than the join tolerance: collinear within it, extents overlapping. */
function liesOn(face: { a: Pt; b: Pt }, other: { a: Pt; b: Pt }): boolean {
  const dx = face.b.x - face.a.x;
  const dy = face.b.y - face.a.y;
  const length = Math.hypot(dx, dy);
  const along = (p: Pt) => ((p.x - face.a.x) * dx + (p.y - face.a.y) * dy) / length;
  const across = (p: Pt) => Math.abs((p.x - face.a.x) * dy - (p.y - face.a.y) * dx) / length;
  if (across(other.a) > JOIN_TOLERANCE_MM || across(other.b) > JOIN_TOLERANCE_MM) return false;
  const [lo, hi] = [along(other.a), along(other.b)].sort((m, n) => m - n) as [number, number];
  return Math.min(length, hi) - Math.max(0, lo) > JOIN_TOLERANCE_MM;
}

export const wallFaceEdits = {
  /**
   * Add Wall faces to a Level, one straight face per entry (a drawn polyline is one face per
   * segment), each with the next `wall-face-<n>` ID. The Walls are paired again around them
   * and the rooms of the Level re-trace their loops. With `refuseOnFaces`, a face that lies on an
   * existing face of the Level (collinear within the join tolerance, extents overlapping) refuses
   * the whole edit; Rectangle room sets it, Wall face tool chains do not.
   */
  addWallFaces(
    plan: Plan,
    {
      levelId,
      faces,
      refuseOnFaces,
    }: { levelId: string; faces: { a: Pt; b: Pt }[]; refuseOnFaces?: boolean },
  ): Plan {
    requireLevel(plan, levelId);
    if (faces.length === 0) throw new EditError("no Wall faces to add");
    if (refuseOnFaces) {
      const existing = plan.wallFaces.filter((f) => f.levelId === levelId);
      if (faces.some((face) => existing.some((other) => liesOn(face, other)))) {
        throw new EditError(FACES_ON_FACES);
      }
    }
    const counters = { ...plan.counters };
    const added = faces.map(({ a, b }) => {
      requirePoint(a);
      requirePoint(b);
      if (a.x === b.x && a.y === b.y) throw new EditError("a Wall face needs two different ends");
      return { id: nextId(counters, "wall-face"), levelId, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } };
    });
    const next = { ...plan, counters, wallFaces: [...plan.wallFaces, ...added] };
    const paired = pairWalls(
      plan,
      next,
      added.map((f) => f.id),
    );
    return assignDeviceSpaces(retraceRooms(paired, [levelId]));
  },

  /**
   * Delete Wall faces with what hangs off them: their Openings and wall devices (and what reaches
   * those), and their place in the roof's Eave faces. The faces they were paired with are paired
   * again; a stretch left without a partner becomes unpaired. The rooms re-trace their loops; one
   * whose loop opens keeps its outline.
   */
  deleteWallFaces(plan: Plan, { faceIds }: { faceIds: string[] }): Plan {
    if (faceIds.length === 0) throw new EditError("no Wall faces to delete");
    for (const id of faceIds) {
      if (!plan.wallFaces.some((f) => f.id === id)) throw new EditError(`Wall face ${id} does not exist`);
    }
    const levelIds = plan.wallFaces.filter((f) => faceIds.includes(f.id)).map((f) => f.levelId);
    return assignDeviceSpaces(
      retraceRooms(pairWalls(plan, removeObjects(plan, "wallFaces", faceIds), faceIds), levelIds),
    );
  },
} satisfies EditHandlers;
