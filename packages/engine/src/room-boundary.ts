import { JOIN_TOLERANCE_MM } from "./rooms.ts";
import type { Plan } from "./schema.ts";

/*
 * What bounds a room: the Wall faces and Room dividers its outline (and its holes) is traced
 * along, and the Walls on those stretches. A Wall counts by its own span on the face, so a long
 * face shared by two rooms gives each room only its own Walls. Isolate uses it to keep a room's
 * Walls in 3D.
 */

interface Vec {
  readonly x: number;
  readonly y: number;
}
type Seg = readonly [Vec, Vec];

export interface RoomBoundary {
  readonly faceIds: ReadonlySet<string>;
  readonly wallIds: ReadonlySet<string>;
  readonly dividerIds: ReadonlySet<string>;
}

/** A stretch counts once it runs along an outline edge for at least this long (mm). */
const MIN_RUN_MM = 50;

const edgesOf = (ring: readonly Vec[]): Seg[] =>
  ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const);

/** How far `seg` runs along `edge` (mm), or 0 when it is off the edge's line. */
function runAlong([a, b]: Seg, [p, q]: Seg): number {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return 0;
  const off = (v: Vec) => Math.abs(((v.x - p.x) * dy - (v.y - p.y) * dx) / length);
  if (off(a) > JOIN_TOLERANCE_MM || off(b) > JOIN_TOLERANCE_MM) return 0;
  const along = (v: Vec) => ((v.x - p.x) * dx + (v.y - p.y) * dy) / length;
  const [s, e] = [along(a), along(b)].sort((m, n) => m - n) as [number, number];
  return Math.max(0, Math.min(e, length) - Math.max(s, 0));
}

const EMPTY: RoomBoundary = { faceIds: new Set(), wallIds: new Set(), dividerIds: new Set() };

/** The Wall faces, Walls and Room dividers along a room's outline; empty for the Outdoor area or a Space that is gone. */
export function roomBoundary(plan: Plan, spaceId: string): RoomBoundary {
  const room = plan.spaces.find((s) => s.id === spaceId);
  if (room === undefined || room.kind === "outdoor") return EMPTY;
  const outline = [room.polygon.outline, ...room.polygon.holes].flatMap(edgesOf);
  const onOutline = (seg: Seg) => outline.some((edge) => runAlong(seg, edge) >= MIN_RUN_MM);
  const faces = new Map(plan.wallFaces.filter((f) => f.levelId === room.levelId).map((f) => [f.id, f]));
  const faceIds = new Set([...faces.values()].filter((f) => onOutline([f.a, f.b])).map((f) => f.id));
  const wallIds = new Set<string>();
  for (const wall of plan.walls)
    wall.faceIds.forEach((faceId, i) => {
      const face = faces.get(faceId);
      if (face === undefined || !faceIds.has(faceId)) return;
      const span = wall.spans[i]!;
      const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y) || 1;
      const at = (mm: number): Vec => ({
        x: face.a.x + ((face.b.x - face.a.x) * mm) / length,
        y: face.a.y + ((face.b.y - face.a.y) * mm) / length,
      });
      if (onOutline([at(span.fromMm), at(span.toMm)])) wallIds.add(wall.id);
    });
  const dividerIds = new Set(
    plan.roomDividers
      .filter((d) => d.levelId === room.levelId && edgesOf(d.polyline).slice(0, -1).some(onOutline))
      .map((d) => d.id),
  );
  return { faceIds, wallIds, dividerIds };
}
