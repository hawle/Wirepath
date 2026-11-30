import type { Plan } from "@wirepath/engine";
import { snapPoint, type SnapContext, type SnapKind, type SnapResult } from "../canvas/snapping.ts";
import type { Point } from "../view/matrix.ts";

/** The grid attic areas fall back to, in mm. */
export const AREA_GRID_MM = 100;

/** Headroom band lines: the Eave faces and the distances from them at which a band changes. */
export interface BandLines {
  readonly eaves: readonly { readonly a: Point; readonly b: Point }[];
  /** Distances from an Eave face, in mm: the 0.5 m and 1.2 m Headroom lines (0 or less: none). */
  readonly radiiMm: readonly number[];
}

export interface AreaSnapContext {
  readonly levelId: string;
  /** The Wall faces; those of `levelId` are references (every one, the Eave faces included). */
  readonly faces: Plan["wallFaces"];
  /** The other Attic areas' polygons, whose corners and edges come first. */
  readonly areas: readonly (readonly Point[])[];
  /** The corners of the shape being drawn, so it can close on its first one. */
  readonly draft?: readonly Point[];
  /** Headroom band lines while the shading is on; null when it is off or there are none. */
  readonly bands: BandLines | null;
  /** Where the segment being drawn starts, for the angle snap. */
  readonly from?: Point;
  /** How near a target must be, in plan mm. */
  readonly radiusMm: number;
  /** Alt: no snapping. */
  readonly alt: boolean;
  /** Shift: the angle is free (the other snaps stay). */
  readonly shift: boolean;
}

type Segment = { readonly a: Point; readonly b: Point };

const round = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });
const free = (point: Point, kind: SnapKind | null = null): SnapResult => ({
  point,
  kind,
  also: null,
  angle: null,
  guides: [],
});

/** A segment as a Wall face of the Level, which is what the shared snapper takes as a target. */
const asFace = (levelId: string, id: string, { a, b }: Segment) => ({ id, levelId, a, b });

const edgesOf = (polygon: readonly Point[]): Segment[] =>
  polygon.map((a, i) => ({ a, b: polygon[(i + 1) % polygon.length]! }));

const distanceToSegment = (p: Point, { a, b }: Segment): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

/** The direction (radians) of the Wall face of the Level nearest to `p`, or undefined when there is none. */
function nearestFaceDirection(faces: Plan["wallFaces"], levelId: string, p: Point): number | undefined {
  let best: { d: number; angle: number } | undefined;
  for (const f of faces) {
    if (f.levelId !== levelId || (f.a.x === f.b.x && f.a.y === f.b.y)) continue;
    const d = distanceToSegment(p, f);
    if (best === undefined || d < best.d) best = { d, angle: Math.atan2(f.b.y - f.a.y, f.b.x - f.a.x) };
  }
  return best?.angle;
}

/** Band lines as segments: each Eave face moved sideways by each radius, to both sides. */
function bandSegments({ eaves, radiiMm }: BandLines): Segment[] {
  return eaves.flatMap((eave) => {
    const length = Math.hypot(eave.b.x - eave.a.x, eave.b.y - eave.a.y);
    if (length === 0) return [];
    const nx = -(eave.b.y - eave.a.y) / length;
    const ny = (eave.b.x - eave.a.x) / length;
    return radiiMm
      .filter((r) => r > 0)
      .flatMap((r) =>
        [1, -1].map((side) => ({
          a: { x: eave.a.x + nx * r * side, y: eave.a.y + ny * r * side },
          b: { x: eave.b.x + nx * r * side, y: eave.b.y + ny * r * side },
        })),
      );
  });
}

/** Rename what the shared snapper calls a face or endpoint to what the area tools call it. */
function renamed(result: SnapResult, names: Partial<Record<SnapKind, SnapKind>>): SnapResult {
  const kind = result.kind === null ? null : (names[result.kind] ?? result.kind);
  const also = result.also === null ? null : (names[result.also] ?? result.also);
  return { ...result, kind, also: also === kind ? null : also };
}

/** The length along the held angle goes to the grid: the point stays on the line from `from`. */
function roundedAlong(result: SnapResult, from: Point, gridMm: number): SnapResult {
  const dx = result.point.x - from.x;
  const dy = result.point.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return result;
  const rounded = Math.max(gridMm, Math.round(length / gridMm) * gridMm);
  const point = round({ x: from.x + (dx / length) * rounded, y: from.y + (dy / length) * rounded });
  return { ...result, point, guides: result.guides.map((g) => ({ a: g.a, b: point })) };
}

/**
 * Where a corner of an Attic area lands for a cursor position. Pure; positions are plan mm. The
 * snaps, first to win first:
 *  1. other areas' corners and edges (and the corners drawn so far);
 *  2. the Level's Wall faces: their ends, the faces, their extensions;
 *  3. Headroom band lines, while the shading is on;
 *  4. a 10 cm grid.
 * The angle from the segment's start snaps to 0, 45 and 90 degrees counted from the nearest Wall
 * face, and Shift frees it. A held angle also holds against targets 2 and 3 where they cross it;
 * on its own it keeps the point on the line, with the length rounded to 10 cm. Alt turns it all off.
 */
export function snapAreaPoint(cursor: Point, context: AreaSnapContext): SnapResult {
  if (context.alt) return free(round(cursor));
  const { levelId, faces, radiusMm, from } = context;

  // 1. Areas: corners, then edges.
  const areaEdges = context.areas.flatMap(edgesOf).map((s, i) => asFace(levelId, `area-edge-${i}`, s));
  const corners = [...context.areas.flat(), ...(context.draft ?? [])];
  const onArea = snapPoint(cursor, {
    faces: areaEdges,
    levelId,
    radiusMm,
    points: corners,
    snaps: ["endpoint", "face"],
  });
  if (onArea.kind !== null) return renamed(onArea, { endpoint: "areaCorner", face: "areaEdge" });

  // The angle is counted from the nearest Wall face to where the segment starts.
  const angleOn = from !== undefined && !context.shift;
  const base = from === undefined ? undefined : nearestFaceDirection(faces, levelId, from);
  const angled = {
    ...(from === undefined ? {} : { from }),
    ...(base === undefined ? {} : { angleBase: base }),
  };
  const withAngle = (snaps: SnapKind[]): SnapKind[] => (angleOn ? [...snaps, "angle"] : snaps);
  const target = (over: Partial<SnapContext>): SnapContext => ({
    levelId,
    radiusMm,
    faces,
    ...angled,
    ...over,
  });

  // 2. The Level's Wall faces.
  const onFace = snapPoint(cursor, target({ snaps: withAngle(["endpoint", "face", "extension"]) }));
  if (onFace.kind !== null && onFace.kind !== "angle") return onFace;

  // 3. Headroom band lines.
  if (context.bands !== null) {
    const lines = bandSegments(context.bands).map((s, i) => asFace(levelId, `band-${i}`, s));
    const onBand = snapPoint(cursor, target({ faces: lines, snaps: withAngle(["face"]) }));
    if (onBand.kind === "face") return renamed(onBand, { face: "band" });
  }

  // Only the angle holds: stay on its line, the length on the grid.
  if (onFace.kind === "angle" && from !== undefined) return roundedAlong(onFace, from, AREA_GRID_MM);

  // 4. The grid.
  const grid = (v: number) => Math.round(v / AREA_GRID_MM) * AREA_GRID_MM;
  return free({ x: grid(cursor.x), y: grid(cursor.y) }, "grid");
}
