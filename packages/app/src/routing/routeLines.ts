import { compareIds, levelsByElevation, type Plan } from "@wirepath/engine";

type Pt = { readonly x: number; readonly y: number };
type P3 = Pt & { readonly z: number };

/** One cable's stretch of run on the plan, between two points where cables join or part. */
export interface RouteLine {
  readonly key: string;
  /** The stretch it is on: the same for every cable side by side there. */
  readonly stretch: string;
  /** The Segment it comes from (its kind names the run), and its height (plan mm, the lower end). */
  readonly segmentId: string;
  readonly z: number;
  readonly cableId: string;
  readonly circuitId: string;
  /** Attic runs are drawn solid, wall-zone runs (and any other run with length on the plan) dashed. */
  readonly kind: "attic" | "wall";
  readonly a: Pt;
  readonly b: Pt;
  /** Its place among the `count` cables on this stretch, side by side across it (0 is leftmost from a to b). */
  readonly slot: number;
  readonly count: number;
}

/** The z range (plan mm, absolute) of a Level: from its floor up to the next Level's floor. */
export function levelHeights(
  plan: Plan,
  levelId: string,
): { readonly low: number; readonly high: number } | null {
  const levels = levelsByElevation(plan);
  const i = levels.findIndex((l) => l.id === levelId);
  if (i < 0) return null;
  return { low: levels[i]!.elevationMm, high: levels[i + 1]?.elevationMm ?? Infinity };
}

interface Piece {
  cableId: string;
  circuitId: string;
  segmentId: string;
  z: number;
  kind: "attic" | "wall";
  a: Pt;
  b: Pt;
}

const pointKey = (p: Pt) => `${p.x},${p.y}`;
/** Points nearer than this to a run (plan mm) lie on it. */
const ON_LINE_MM = 0.5;

/** Where on a→b the point lies (0 at a, 1 at b), or null when it is off the line or at an end. */
function along(a: Pt, b: Pt, p: Pt): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2;
  if (t <= 0 || t >= 1) return null;
  const off = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / Math.sqrt(length2);
  return off <= ON_LINE_MM ? t : null;
}

const cache = new WeakMap<Plan, Map<string, RouteLine[]>>();

/**
 * The saved Routes of a Level as lines on the plan, from its Segments. Every run is split where
 * another run's bend or end lies on it, so cables sharing a stretch get the same pieces, and those
 * are numbered side by side (in cable id order). Runs with no length on the plan (Drops, Device
 * stubs) are left out; the Drill points show where they pass. The same Plan gives the same array.
 */
export function routeLines(plan: Plan, levelId: string): RouteLine[] {
  let byLevel = cache.get(plan);
  if (byLevel === undefined) cache.set(plan, (byLevel = new Map()));
  let lines = byLevel.get(levelId);
  if (lines === undefined) byLevel.set(levelId, (lines = computeLines(plan, levelId)));
  return lines;
}

function computeLines(plan: Plan, levelId: string): RouteLine[] {
  const heights = levelHeights(plan, levelId);
  if (heights === null) return [];
  const cables = new Map(plan.cables.map((c) => [c.id, c]));
  const routes = new Map(plan.routes.map((r) => [r.id, r]));

  const pieces: Piece[] = [];
  for (const segment of plan.segments) {
    const cable = cables.get(routes.get(segment.routeId)?.cableId ?? "");
    if (cable === undefined) continue;
    const kind = segment.kind === "attic" ? "attic" : "wall";
    segment.path.forEach((q: P3, i) => {
      const p = segment.path[i - 1];
      if (p === undefined || (p.x === q.x && p.y === q.y)) return;
      const z = Math.min(p.z, q.z);
      if (z < heights.low || z >= heights.high) return;
      pieces.push({
        cableId: cable.id,
        circuitId: cable.circuitId,
        segmentId: segment.id,
        z,
        kind,
        a: p,
        b: q,
      });
    });
  }

  // Split each piece at every other piece's end lying on it.
  const ends = new Map<string, Pt>();
  for (const piece of pieces) for (const p of [piece.a, piece.b]) ends.set(pointKey(p), { x: p.x, y: p.y });
  const points = [...ends.values()];
  const split: Piece[] = [];
  for (const piece of pieces) {
    const cuts = points
      .map((p) => ({ p, t: along(piece.a, piece.b, p) }))
      .filter((c): c is { p: Pt; t: number } => c.t !== null)
      .sort((u, v) => u.t - v.t)
      .map((c) => c.p);
    const stops = [piece.a, ...cuts, piece.b];
    for (let i = 1; i < stops.length; i++) split.push({ ...piece, a: stops[i - 1]!, b: stops[i]! });
  }

  // Group by stretch (either direction), and number the cables on each.
  const groups = new Map<string, { a: Pt; b: Pt; pieces: Piece[] }>();
  for (const piece of split) {
    const forward = compareIds(pointKey(piece.a), pointKey(piece.b)) <= 0;
    const [a, b] = forward ? [piece.a, piece.b] : [piece.b, piece.a];
    const key = `${piece.kind}:${pointKey(a)}:${pointKey(b)}`;
    let group = groups.get(key);
    if (group === undefined) groups.set(key, (group = { a, b, pieces: [] }));
    if (!group.pieces.some((p) => p.cableId === piece.cableId)) group.pieces.push(piece);
  }
  const lines: RouteLine[] = [];
  for (const [key, group] of groups) {
    const sorted = group.pieces.sort((u, v) => compareIds(u.cableId, v.cableId));
    sorted.forEach((piece, slot) =>
      lines.push({
        key: `${key}:${piece.cableId}`,
        stretch: key,
        segmentId: piece.segmentId,
        z: piece.z,
        cableId: piece.cableId,
        circuitId: piece.circuitId,
        kind: piece.kind,
        a: group.a,
        b: group.b,
        slot,
        count: sorted.length,
      }),
    );
  }
  return lines;
}
