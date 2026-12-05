import { compareIds, levelsByElevation, type Plan } from "@wirepath/engine";

type P3 = { readonly x: number; readonly y: number; readonly z: number };

/** One cable's straight stretch of run in 3D, between two points where cables join or part. */
export interface RouteRun {
  readonly cableId: string;
  readonly circuitId: string;
  readonly segmentId: string;
  /** The Level it is drawn with (by its lower end), so Show Levels up to … hides it with its Level. */
  readonly levelId: string;
  /** Attic runs are drawn solid; wall-zone runs, Drops and Device stubs dashed. */
  readonly kind: "attic" | "wall";
  readonly a: P3;
  readonly b: P3;
  /** Its place among the `count` cables on this stretch, side by side across it. */
  readonly slot: number;
  readonly count: number;
}

/** One cable's runs on one Level, with a signature that is the same string when they are the same. */
export interface CableRuns {
  readonly cableId: string;
  readonly circuitId: string;
  readonly levelId: string;
  readonly runs: readonly RouteRun[];
  readonly signature: string;
}

/** Points nearer than this to a run (mm) lie on it. */
const ON_LINE_MM = 0.5;

const pointKey = (p: P3) => `${p.x},${p.y},${p.z}`;

/** Where on a→b the point lies (0 at a, 1 at b), or null when it is off the run or at an end. */
function along(a: P3, b: P3, p: P3): number | null {
  const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const length2 = d.x * d.x + d.y * d.y + d.z * d.z;
  const v = { x: p.x - a.x, y: p.y - a.y, z: p.z - a.z };
  const t = (v.x * d.x + v.y * d.y + v.z * d.z) / length2;
  if (t <= 0 || t >= 1) return null;
  const off2 = (v.x - t * d.x) ** 2 + (v.y - t * d.y) ** 2 + (v.z - t * d.z) ** 2;
  return off2 <= ON_LINE_MM * ON_LINE_MM ? t : null;
}

interface Piece {
  cableId: string;
  circuitId: string;
  segmentId: string;
  kind: "attic" | "wall";
  a: P3;
  b: P3;
}

const cache = new WeakMap<object, { plan: Plan; runs: readonly CableRuns[] }>();

/**
 * The Plan's saved Routes as 3D runs, grouped per cable and Level. Like the 2D `routeLines`, every
 * run is split where another run's bend or end lies on it, so cables sharing a stretch get the
 * same pieces, numbered side by side in cable id order. Drops and Device stubs are kept (they have
 * height in 3D). Worked out again only when the Routes, cables or Levels change, so a drag's
 * previews reuse it.
 */
export function routeRuns(plan: Plan): readonly CableRuns[] {
  const hit = cache.get(plan.segments);
  if (
    hit !== undefined &&
    hit.plan.routes === plan.routes &&
    hit.plan.cables === plan.cables &&
    hit.plan.levels === plan.levels
  )
    return hit.runs;
  const runs = compute(plan);
  cache.set(plan.segments, { plan, runs });
  return runs;
}

/**
 * The Level a height (absolute mm) is drawn with: the highest whose floor is at or below it, or the
 * lowest Level for a height below every floor. Undefined when there are no Levels.
 */
export function levelAtHeight(plan: Plan, z: number): string | undefined {
  let id: string | undefined;
  for (const level of levelsByElevation(plan)) if (id === undefined || level.elevationMm <= z) id = level.id;
  return id;
}

function compute(plan: Plan): CableRuns[] {
  if (plan.levels.length === 0) return [];
  const levelAt = (z: number) => levelAtHeight(plan, z)!;
  const cables = new Map(plan.cables.map((c) => [c.id, c]));
  const routes = new Map(plan.routes.map((r) => [r.id, r]));

  const pieces: Piece[] = [];
  for (const segment of plan.segments) {
    const cable = cables.get(routes.get(segment.routeId)?.cableId ?? "");
    if (cable === undefined) continue;
    const kind = segment.kind === "attic" ? "attic" : "wall";
    for (let i = 1; i < segment.path.length; i++) {
      const a = segment.path[i - 1]!;
      const b = segment.path[i]!;
      if (a.x === b.x && a.y === b.y && a.z === b.z) continue;
      pieces.push({ cableId: cable.id, circuitId: cable.circuitId, segmentId: segment.id, kind, a, b });
    }
  }

  // Split each piece at every other piece's end on it (points sorted by x, so each piece looks
  // only at the points within its own x range).
  const ends = new Map<string, P3>();
  for (const piece of pieces) for (const p of [piece.a, piece.b]) ends.set(pointKey(p), p);
  const points = [...ends.values()].sort((p, q) => p.x - q.x);
  const firstAtLeast = (x: number) => {
    let lo = 0;
    let hi = points.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid]!.x < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const split: Piece[] = [];
  for (const piece of pieces) {
    const low = Math.min(piece.a.x, piece.b.x) - ON_LINE_MM;
    const high = Math.max(piece.a.x, piece.b.x) + ON_LINE_MM;
    const cuts: { p: P3; t: number }[] = [];
    for (let i = firstAtLeast(low); i < points.length && points[i]!.x <= high; i++) {
      const t = along(piece.a, piece.b, points[i]!);
      if (t !== null) cuts.push({ p: points[i]!, t });
    }
    cuts.sort((u, v) => u.t - v.t);
    const stops = [piece.a, ...cuts.map((c) => c.p), piece.b];
    for (let i = 1; i < stops.length; i++) split.push({ ...piece, a: stops[i - 1]!, b: stops[i]! });
  }

  // Group by stretch (either direction) and number the cables on each.
  const groups = new Map<string, { a: P3; b: P3; pieces: Piece[] }>();
  for (const piece of split) {
    const forward = compareIds(pointKey(piece.a), pointKey(piece.b)) <= 0;
    const [a, b] = forward ? [piece.a, piece.b] : [piece.b, piece.a];
    const key = `${pointKey(a)}:${pointKey(b)}`;
    let group = groups.get(key);
    if (group === undefined) groups.set(key, (group = { a, b, pieces: [] }));
    if (!group.pieces.some((p) => p.cableId === piece.cableId)) group.pieces.push(piece);
  }
  const byCable = new Map<
    string,
    { cableId: string; circuitId: string; levelId: string; runs: RouteRun[] }
  >();
  for (const group of groups.values()) {
    const sorted = group.pieces.sort((u, v) => compareIds(u.cableId, v.cableId));
    sorted.forEach((piece, slot) => {
      const levelId = levelAt(Math.min(group.a.z, group.b.z));
      const id = `${piece.cableId}:${levelId}`;
      let entry = byCable.get(id);
      if (entry === undefined)
        byCable.set(id, (entry = { cableId: piece.cableId, circuitId: piece.circuitId, levelId, runs: [] }));
      entry.runs.push({
        cableId: piece.cableId,
        circuitId: piece.circuitId,
        segmentId: piece.segmentId,
        levelId,
        kind: piece.kind,
        a: group.a,
        b: group.b,
        slot,
        count: sorted.length,
      });
    });
  }
  return [...byCable.values()]
    .sort((u, v) => compareIds(`${u.cableId}:${u.levelId}`, `${v.cableId}:${v.levelId}`))
    .map((entry) => ({
      ...entry,
      signature: entry.runs
        .map((r) => `${r.kind}${pointKey(r.a)}>${pointKey(r.b)}#${r.slot}/${r.count}@${r.segmentId}`)
        .join("|"),
    }));
}
