import { pointInRing, type Ring } from "./geometry.ts";
import { MAX_WALL_THICKNESS_MM } from "./pairing.ts";
import type { Plan } from "./schema.ts";

type Point = { x: number; y: number };

/**
 * How far a Wall's band runs along one of its faces: its span, taken on to the end of the face
 * when that is no more than a Wall thickness away. A face of a corner runs on past the stretch
 * paired with its partner, by the thickness of the Wall that meets it; taking the span to the
 * face end closes the corner square, which the two bands would leave open.
 */
export function bandReach(
  face: Plan["wallFaces"][number],
  span: { fromMm: number; toMm: number },
): { fromMm: number; toMm: number } {
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  return {
    fromMm: span.fromMm <= MAX_WALL_THICKNESS_MM ? 0 : span.fromMm,
    toMm: length - span.toMm <= MAX_WALL_THICKNESS_MM ? length : span.toMm,
  };
}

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
  const [r1, r2] = [bandReach(first, span1), bandReach(second, span2)];
  const p0 = along(first, r1.fromMm);
  const p1 = along(first, r1.toMm);
  const q0 = along(second, r2.fromMm);
  const q1 = along(second, r2.toMm);
  const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  // The second face may run the other way; join the nearer ends so the band is not twisted.
  const straight = d(p0, q0) + d(p1, q1) <= d(p0, q1) + d(p1, q0);
  return straight ? [p0, p1, q1, q0] : [p0, p1, q0, q1];
}

/**
 * The building on a Level, as polygons: its rooms' outlines and the bands of its paired Walls
 * (taken out to the end of their faces at the corners, so a traced house has no gaps).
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

/**
 * Whether the building's outline closes on the Level: it has a room, and rooms exist only where
 * a loop of faces (and Room dividers) encloses ground. Until then there is no outside to speak
 * of, so the Outdoor area is not shown or picked.
 */
export function buildingClosed(plan: Plan, levelId: string): boolean {
  return plan.spaces.some((s) => s.levelId === levelId && s.kind !== "outdoor");
}

/** Whether a point on the Level lies in the building (a room or a Wall band; see `buildingFootprint`). */
export function inBuilding(plan: Plan, levelId: string, point: Point): boolean {
  return buildingFootprint(plan, levelId).some((ring) => pointInRing(point, ring));
}

/**
 * The Level's Outdoor area under a point: its Outdoor Space when the building's outline is closed
 * and the point is outside the building, else null.
 */
export function outdoorAt(plan: Plan, levelId: string, point: Point): string | null {
  if (!buildingClosed(plan, levelId) || inBuilding(plan, levelId, point)) return null;
  return plan.spaces.find((s) => s.levelId === levelId && s.kind === "outdoor")?.id ?? null;
}
