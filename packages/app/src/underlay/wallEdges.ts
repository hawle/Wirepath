import type { Point } from "../view/matrix.ts";
import { planToImage, type Placement } from "./geometry.ts";

/**
 * Walls in the Underlay's pixels: where the dark, filled stretches along a line are, and from
 * that the far edge of a wall seen from one of its faces. Pure, over a grid of RGBA pixels.
 *
 * The Wall-pair tool uses `oppositeWallEdge` for its partner. Opening snaps look for the gaps in
 * a wall the same way: `inkRuns` along the face, and the stretches between runs are the gaps.
 */

/** Decoded RGBA pixels, row by row from the top left. */
export interface PixelGrid {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

/** A stretch of a sampled line, in mm from its start. */
export interface Run {
  readonly fromMm: number;
  readonly toMm: number;
}

/** A pixel is wall ink when it is opaque, dark and grey: not a coloured floor, not paper. */
const DARK = 150;
const GREY = 28;

/** Whether the pixel (x, y) of the grid is ink; outside the grid is not. */
export function inkAt(grid: PixelGrid, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return false;
  const i = (y * grid.width + x) * 4;
  const { data } = grid;
  const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
  return a >= 128 && (r + g + b) / 3 < DARK && Math.max(r, g, b) - Math.min(r, g, b) < GREY;
}

/**
 * The ink along a line: `count` samples `stepMm` apart from `from` in the unit direction `dir`
 * (plan mm). Sample k stands for the stretch from k·step to (k+1)·step. Returns the stretches
 * of ink, in mm from `from`.
 */
export function inkRuns(
  grid: PixelGrid,
  placement: Placement,
  from: Point,
  dir: Point,
  stepMm: number,
  count: number,
): Run[] {
  const runs: Run[] = [];
  let start: number | null = null;
  for (let k = 0; k <= count; k++) {
    const mid = (k + 0.5) * stepMm;
    const px = planToImage(placement, { x: from.x + dir.x * mid, y: from.y + dir.y * mid });
    const ink = k < count && inkAt(grid, Math.floor(px.x), Math.floor(px.y));
    if (ink && start === null) start = k;
    if (!ink && start !== null) {
      runs.push({ fromMm: start * stepMm, toMm: k * stepMm });
      start = null;
    }
  }
  return runs;
}

/** One station about every this many mm along the face, at least 5 and at most 60 of them. */
const STATION_SPACING_MM = 250;
/** How many stations must find an edge, and agree, for the face to have one; and what share of all. */
const AGREEING = 3;
const AGREEING_SHARE = 0.2;
/** The wall starts within this many pixels of the face line (a click is never exact). */
const START_PX = 3;
/** Gaps in the ink shorter than this many pixels are anti-aliasing, not a wall edge. */
const CLOSE_PX = 2;

/** Runs whose gap is at most `closeMm` joined into one. */
function closed(runs: Run[], closeMm: number): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (last !== undefined && run.fromMm - last.toMm <= closeMm)
      out[out.length - 1] = { ...last, toMm: run.toMm };
    else out.push(run);
  }
  return out;
}

/**
 * How far from a face the wall behind it ends, in mm: the wall's thickness when the face is on
 * the near edge of a wall drawn as a filled dark band in the image. `side` is 1 for the
 * face's left (the normal (-uy, ux), u running from a to b) and -1 for its right.
 *
 * The image is read along the normal at stations along the face (one about every 25 cm, at
 * least five); an edge counts when at least three stations, and a fifth of them, agree on it: a
 * window or a door leaves the others out. Null when there is no wall on that side, or its far
 * edge is not within `minMm` to `maxMm`.
 */
export function oppositeWallEdge(
  grid: PixelGrid,
  placement: Placement,
  face: { a: Point; b: Point },
  side: 1 | -1,
  { minMm, maxMm }: { minMm: number; maxMm: number },
): number | null {
  const dx = face.b.x - face.a.x;
  const dy = face.b.y - face.a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;
  const normal = { x: (-dy / length) * side, y: (dx / length) * side };
  const step = placement.mmPerPx;
  const count = Math.ceil(maxMm / step) + START_PX + 2;

  const stations = Math.min(60, Math.max(5, Math.round(length / STATION_SPACING_MM)));
  const edges: number[] = [];
  for (let i = 1; i <= stations; i++) {
    const fraction = i / (stations + 1);
    const from = { x: face.a.x + dx * fraction, y: face.a.y + dy * fraction };
    const runs = closed(inkRuns(grid, placement, from, normal, step, count), CLOSE_PX * step);
    const wall = runs.find((run) => run.fromMm <= START_PX * step);
    if (wall !== undefined && wall.toMm >= minMm && wall.toMm <= maxMm) edges.push(wall.toMm);
  }

  // The edge most stations agree on (windows and doors leave some out, or give other values).
  edges.sort((p, q) => p - q);
  let best: number[] = [];
  for (const [i, edge] of edges.entries()) {
    const near = edges.slice(i).filter((e) => e - edge <= 2 * step);
    if (near.length > best.length) best = near;
  }
  if (best.length < Math.max(AGREEING, Math.ceil(stations * AGREEING_SHARE))) return null;
  return best[Math.floor(best.length / 2)]!;
}
