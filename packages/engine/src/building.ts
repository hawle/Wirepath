import type { Ring } from "./geometry.ts";
import type { Plan } from "./schema.ts";

type Point = { x: number; y: number };

/** The band of a Wall of two faces: the quadrilateral between them over their spans; null for a Wall of one face. */
function wallBand(plan: Plan, wall: Plan["walls"][number]): Point[] | null {
  if (wall.faceIds.length !== 2) return null;
  const [first, second] = wall.faceIds.map((id) => plan.wallFaces.find((f) => f.id === id));
  const [span1, span2] = wall.spans;
  if (first === undefined || second === undefined || span2 === undefined) return null;
  const along = (face: Plan["wallFaces"][number], mm: number): Point => {
    const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
    return {
      x: face.a.x + ((face.b.x - face.a.x) * mm) / length,
      y: face.a.y + ((face.b.y - face.a.y) * mm) / length,
    };
  };
  const p0 = along(first, span1.fromMm);
  const p1 = along(first, span1.toMm);
  const q0 = along(second, span2.fromMm);
  const q1 = along(second, span2.toMm);
  const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  // The second face may run the other way; join the nearer ends so the band is not twisted.
  const straight = d(p0, q0) + d(p1, q1) <= d(p0, q1) + d(p1, q0);
  return straight ? [p0, p1, q1, q0] : [p0, p1, q0, q1];
}

/**
 * The building on a Level, as polygons: its rooms' outlines and the bands of its paired Walls.
 * This is what the roof covers, so the attic and its Headroom shading are measured against it;
 * when the building gets an outline of its own, this is where it comes from. Empty while the
 * Level has neither.
 */
export function buildingFootprint(plan: Plan, levelId: string): Ring[] {
  const faceLevel = new Map(plan.wallFaces.map((f) => [f.id, f.levelId]));
  const rooms = plan.spaces.flatMap((s) =>
    s.levelId === levelId && s.kind !== "outdoor" ? [s.polygon.outline] : [],
  );
  const bands = plan.walls.flatMap((wall) => {
    if (faceLevel.get(wall.faceIds[0]) !== levelId) return [];
    const band = wallBand(plan, wall);
    return band === null ? [] : [band];
  });
  return [...rooms, ...bands];
}
