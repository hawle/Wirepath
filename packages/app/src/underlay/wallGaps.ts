import type { Point } from "../view/matrix.ts";
import type { Placement } from "./geometry.ts";
import { inkRuns, type PixelGrid, type Run } from "./wallEdges.ts";

/** A stretch of a face, in mm from its `a`, where the drawn wall is missing. */
export type WallGap = Run;

interface Options {
  /** Narrower breaks are ignored (a speck, a dashed line); about the narrowest door. */
  readonly minGapMm?: number;
  /** How many image pixels either side of the face still count as the wall line. */
  readonly reachPx?: number;
}

const MIN_GAP_MM = 400;
const REACH_PX = 2;

/** Runs sorted and joined where they touch or overlap. */
function united(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of [...runs].sort((p, q) => p.fromMm - q.fromMm)) {
    const last = out[out.length - 1];
    if (last !== undefined && run.fromMm <= last.toMm) {
      if (run.toMm > last.toMm) out[out.length - 1] = { fromMm: last.fromMm, toMm: run.toMm };
    } else out.push(run);
  }
  return out;
}

/**
 * The doors, windows and passages drawn in the Underlay along a Wall face: stretches where the
 * wall line (or fill) the face was traced on is missing, with wall on both sides. The wall's ink
 * is read along the face with `inkRuns` (the wall-pair mode's reader) on a few lines a pixel apart
 * either side of the face, since a click is never exact, and the stretches between the ink runs
 * are the gaps. A break that runs into the face's end or off the picture is not a gap (the end is
 * already a snap, and there is no wall to say), and neither is one narrower than `minGapMm`.
 * Assumes dark lines on a light drawing. Pure.
 *
 * Each gap's `fromMm` and `toMm` are within one pixel of the true edges.
 */
export function findWallGaps(
  grid: PixelGrid,
  placement: Placement,
  face: { readonly a: Point; readonly b: Point },
  { minGapMm = MIN_GAP_MM, reachPx = REACH_PX }: Options = {},
): WallGap[] {
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  if (length === 0) return [];
  const u = { x: (face.b.x - face.a.x) / length, y: (face.b.y - face.a.y) / length };
  const normal = { x: -u.y, y: u.x };
  const step = placement.mmPerPx;
  const count = Math.ceil(length / step);

  const runs: Run[] = [];
  for (let k = -reachPx; k <= reachPx; k++) {
    const from = { x: face.a.x + normal.x * k * step, y: face.a.y + normal.y * k * step };
    runs.push(...inkRuns(grid, placement, from, u, step, count));
  }
  const wall = united(runs);

  const gaps: WallGap[] = [];
  for (let i = 1; i < wall.length; i++) {
    const fromMm = Math.round(wall[i - 1]!.toMm);
    const toMm = Math.round(wall[i]!.fromMm);
    if (toMm - fromMm >= minGapMm) gaps.push({ fromMm, toMm });
  }
  return gaps;
}

/** Both edges of every gap, in order: the targets for the jamb snap. */
export const gapEdges = (gaps: readonly WallGap[]): number[] => gaps.flatMap((g) => [g.fromMm, g.toMm]);
