import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";

/**
 * Where a drawn point lands: the nearest snap target within the radius, else the cursor on whole
 * millimetres. Pure; positions are plan millimetres.
 *
 * Snapping is a list of snappers, each proposing targets near the cursor. This ticket snaps to
 * endpoints; faces, their extensions, 0/45/90° from `from` and alignment with other endpoints
 * are further snappers (and kinds) added to SNAPPERS.
 */

export type SnapKind = "endpoint";

export interface SnapResult {
  readonly point: Point;
  /** What it snapped to; null when the point is free. */
  readonly kind: SnapKind | null;
}

export interface SnapContext {
  /** The Wall faces to snap to; only those of `levelId` count. */
  readonly faces: Plan["wallFaces"];
  readonly levelId: string;
  /** How near a target must be, in plan mm (a fixed number of pixels at the current zoom). */
  readonly radiusMm: number;
  /** More points to snap to, e.g. the corners of the shape being drawn. */
  readonly points?: readonly Point[];
  /** The point the segment being drawn starts from, for snappers that work from it (angles). */
  readonly from?: Point;
  /** Alt is held: no snapping. */
  readonly off?: boolean;
}

/** One proposed target. Lower `rank` wins over a nearer target of a higher rank. */
export interface SnapCandidate {
  readonly point: Point;
  readonly kind: SnapKind;
  readonly rank: number;
}

type Snapper = (cursor: Point, context: SnapContext) => SnapCandidate[];

const endpoints: Snapper = (_cursor, { faces, levelId, points = [] }) =>
  [...faces.filter((f) => f.levelId === levelId).flatMap((f) => [f.a, f.b]), ...points].map((point) => ({
    point,
    kind: "endpoint",
    rank: 0,
  }));

/** Every snapper, in no particular order: rank and distance decide. */
const SNAPPERS: readonly Snapper[] = [endpoints];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const round = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });

export function snapPoint(cursor: Point, context: SnapContext): SnapResult {
  if (context.off !== true) {
    let best: { candidate: SnapCandidate; d: number } | null = null;
    for (const snapper of SNAPPERS) {
      for (const candidate of snapper(cursor, context)) {
        const d = distance(candidate.point, cursor);
        if (d > context.radiusMm) continue;
        if (
          best === null ||
          candidate.rank < best.candidate.rank ||
          (candidate.rank === best.candidate.rank && d < best.d)
        )
          best = { candidate, d };
      }
    }
    if (best !== null) return { point: round(best.candidate.point), kind: best.candidate.kind };
  }
  return { point: round(cursor), kind: null };
}
