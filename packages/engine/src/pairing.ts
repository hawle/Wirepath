import { wallId } from "./derived-ids.ts";
import { compareIds } from "./ids.ts";
import type { Plan } from "./schema.ts";

/*
 * Wall pairing: parallel Wall faces 5–70 cm apart form a Wall over each stretch where they
 * overlap. Where two candidates overlap the same stretch of a face, the nearest wins (a pair is a
 * Wall only where each face is the other's nearest). A face may be in several Walls. A stretch of
 * a face with no partner is a Wall of one face with the project default thickness, unless it lies
 * inside another Wall's band (a corner or a T-junction), where it is no Wall at all.
 *
 * `pairWalls` runs inside every edit that adds, moves or removes Wall faces.
 */

type WallFace = Plan["wallFaces"][number];
type Wall = Plan["walls"][number];
type Span = Wall["spans"][number];
interface Vec {
  x: number;
  y: number;
}

/** Faces closer than this are not a Wall (a double-drawn line, plaster). */
export const MIN_WALL_THICKNESS_MM = 50;
/** Faces further apart than this are not a Wall (a corridor, a niche). */
export const MAX_WALL_THICKNESS_MM = 700;
/** Faces count as parallel up to about 2° apart (the sine of the angle between them). */
const PARALLEL = 0.035;
/** Stretches shorter than this are rounding noise, not Walls or gaps. */
const EPS_MM = 1;
/** How far past the end of a Wall's band its strip still holds a corner or T-junction stretch. */
const JUNCTION_REACH_MM = MAX_WALL_THICKNESS_MM;

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
const along = (a: Vec, u: Vec, t: number): Vec => ({ x: a.x + u.x * t, y: a.y + u.y * t });

interface Geo {
  face: WallFace;
  /** Unit direction from a to b. */
  u: Vec;
  length: number;
}

function geoOf(face: WallFace): Geo {
  const d = sub(face.b, face.a);
  const length = Math.hypot(d.x, d.y);
  return { face, length, u: length === 0 ? { x: 1, y: 0 } : { x: d.x / length, y: d.y / length } };
}

/** A parallel face in range: where it overlaps `f` (in mm along `f`) and how far away it is. */
interface Candidate {
  g: Geo;
  lo: number;
  hi: number;
  distance: number;
}

function candidate(f: Geo, g: Geo): Candidate | null {
  if (g === f || g.face.levelId !== f.face.levelId || g.length === 0) return null;
  if (Math.abs(cross(f.u, g.u)) > PARALLEL) return null;
  const t1 = dot(sub(g.face.a, f.face.a), f.u);
  const t2 = dot(sub(g.face.b, f.face.a), f.u);
  const lo = Math.max(0, Math.min(t1, t2));
  const hi = Math.min(f.length, Math.max(t1, t2));
  if (hi - lo <= EPS_MM) return null;
  // Measured at the middle of the overlap, from f to g's line.
  const mid = along(f.face.a, f.u, (lo + hi) / 2);
  const distance = Math.abs(cross(g.u, sub(mid, g.face.a)));
  if (distance < MIN_WALL_THICKNESS_MM || distance > MAX_WALL_THICKNESS_MM) return null;
  return { g, lo, hi, distance };
}

/** One stretch of a face, in mm from its `a`, and the candidate that won it (null: none). */
interface Run {
  lo: number;
  hi: number;
  winner: Candidate | null;
}

/** The face cut into stretches, each won by its nearest candidate (ties: the lower face ID). */
function runsOf(f: Geo, candidates: readonly Candidate[]): Run[] {
  const cuts = [...new Set([0, f.length, ...candidates.flatMap((c) => [c.lo, c.hi])])].sort((a, b) => a - b);
  const runs: Run[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const lo = cuts[i]!;
    const hi = cuts[i + 1]!;
    if (hi - lo <= 0) continue;
    const mid = (lo + hi) / 2;
    let winner: Candidate | null = null;
    for (const c of candidates) {
      if (c.lo > mid || c.hi < mid) continue;
      if (
        winner === null ||
        c.distance < winner.distance ||
        (c.distance === winner.distance && compareIds(c.g.face.id, winner.g.face.id) < 0)
      )
        winner = c;
    }
    const last = runs[runs.length - 1];
    if (last !== undefined && last.winner?.g === winner?.g) last.hi = hi;
    else runs.push({ lo, hi, winner });
  }
  return runs;
}

/** The faces of one Level, with their candidates and runs worked out on demand. */
class LevelFaces {
  readonly geos: Map<string, Geo>;
  private readonly cands = new Map<string, Candidate[]>();
  private readonly runs = new Map<string, Run[]>();

  constructor(faces: readonly WallFace[]) {
    this.geos = new Map(faces.map((f) => [f.id, geoOf(f)]));
  }

  candidates(id: string): Candidate[] {
    let list = this.cands.get(id);
    if (list === undefined) {
      const f = this.geos.get(id)!;
      list = [...this.geos.values()].flatMap((g) => candidate(f, g) ?? []);
      this.cands.set(id, list);
    }
    return list;
  }

  runsOf(id: string): Run[] {
    let list = this.runs.get(id);
    if (list === undefined) {
      list = runsOf(this.geos.get(id)!, this.candidates(id));
      this.runs.set(id, list);
    }
    return list;
  }
}

/** The stretches (along `f`) where `f` and `g` are each other's nearest candidate. */
function mutualStretches(level: LevelFaces, f: Geo, g: Geo): { lo: number; hi: number; distance: number }[] {
  const mine = level.runsOf(f.face.id).filter((r) => r.winner?.g === g);
  const theirs = level
    .runsOf(g.face.id)
    .filter((r) => r.winner?.g === f)
    .map((r) => {
      const t1 = dot(sub(along(g.face.a, g.u, r.lo), f.face.a), f.u);
      const t2 = dot(sub(along(g.face.a, g.u, r.hi), f.face.a), f.u);
      return { lo: Math.min(t1, t2), hi: Math.max(t1, t2) };
    });
  const out: { lo: number; hi: number; distance: number }[] = [];
  for (const m of mine) {
    for (const t of theirs) {
      const lo = Math.max(m.lo, t.lo);
      const hi = Math.min(m.hi, t.hi);
      if (hi - lo > EPS_MM) out.push({ lo, hi, distance: m.winner!.distance });
    }
  }
  return out.sort((a, b) => a.lo - b.lo);
}

const spanOn = (g: Geo, lo: number, hi: number): Span => {
  const clamp = (t: number) => Math.min(Math.round(g.length), Math.max(0, Math.round(t)));
  return { fromMm: clamp(Math.min(lo, hi)), toMm: clamp(Math.max(lo, hi)) };
};

interface WallDefaults {
  heightMm: number;
  thicknessMm: number;
}

/** The two-face Walls of the pair `f`, `g` (f's ID first), with fresh properties. */
function pairWallsOf(level: LevelFaces, f: Geo, g: Geo, defaults: WallDefaults): Wall[] {
  const stretches = mutualStretches(level, f, g);
  return stretches.map(({ lo, hi, distance }) => {
    const pointLo = along(f.face.a, f.u, lo);
    const pointHi = along(f.face.a, f.u, hi);
    const spanF = spanOn(f, lo, hi);
    const spanG = spanOn(g, dot(sub(pointLo, g.face.a), g.u), dot(sub(pointHi, g.face.a), g.u));
    const faceIds: [string, string] = [f.face.id, g.face.id];
    // A pair overlaps once, unless a nearer face takes a stretch out of the middle: then the
    // stretch tells its Walls apart.
    const id = stretches.length === 1 ? wallId(faceIds) : wallId(faceIds, spanF);
    return {
      id,
      faceIds,
      spans: [spanF, spanG],
      thicknessMm: Math.round(distance),
      heightMm: defaults.heightMm,
      material: "",
      pinned: true,
    };
  });
}

/**
 * The stretch (in mm along `f`) where f's line runs inside the strip between the two faces of
 * `wall`, reaching up to JUNCTION_REACH_MM past the band's ends; null when it does not, or when
 * `f` runs along the Wall rather than across it.
 */
function insideBand(f: Geo, wall: Wall, geos: ReadonlyMap<string, Geo>): [number, number] | null {
  const [p, q] = wall.faceIds.map((id) => geos.get(id));
  if (p === undefined || q === undefined) return null;
  if (Math.abs(cross(f.u, p.u)) <= PARALLEL) return null;
  const start = along(p.face.a, p.u, wall.spans[0].fromMm);
  const length = wall.spans[0].toMm - wall.spans[0].fromMm;
  // Across the Wall, from p toward q.
  const side = cross(p.u, sub(q.face.a, p.face.a)) >= 0 ? 1 : -1;
  const m = { x: -p.u.y * side, y: p.u.x * side };
  // Each coordinate of f's line is linear in t: value = c0 + c1 * t; keep t where it is in range.
  let lo = 0;
  let hi = f.length;
  const keep = (c0: number, c1: number, min: number, max: number) => {
    if (Math.abs(c1) < 1e-9) {
      if (c0 < min || c0 > max) hi = -Infinity;
      return;
    }
    const a = (min - c0) / c1;
    const b = (max - c0) / c1;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  };
  const rel = sub(f.face.a, start);
  // Rounding can leave a sliver under a millimetre at the edges; such gaps are dropped later.
  keep(dot(rel, p.u), dot(f.u, p.u), -JUNCTION_REACH_MM, length + JUNCTION_REACH_MM);
  keep(dot(rel, m), dot(f.u, m), 0, wall.thicknessMm);
  return hi - lo > 0 ? [lo, hi] : null;
}

/** `ranges` minus `cut`, both sorted lists of [lo, hi]. */
function subtract(ranges: [number, number][], cut: [number, number]): [number, number][] {
  return ranges.flatMap(([lo, hi]): [number, number][] => {
    if (cut[1] <= lo || cut[0] >= hi) return [[lo, hi]];
    const out: [number, number][] = [];
    if (cut[0] > lo) out.push([lo, cut[0]]);
    if (cut[1] < hi) out.push([cut[1], hi]);
    return out;
  });
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const boxOf = ({ a, b }: WallFace): Box => ({
  x0: Math.min(a.x, b.x),
  y0: Math.min(a.y, b.y),
  x1: Math.max(a.x, b.x),
  y1: Math.max(a.y, b.y),
});
/** Whether `p` meets `q` grown by `margin` on every side. */
const boxesMeet = (p: Box, q: Box, margin: number) =>
  p.x1 >= q.x0 - margin && p.x0 <= q.x1 + margin && p.y1 >= q.y0 - margin && p.y0 <= q.y1 + margin;

/** The one-face Walls of a face: its stretches in no two-face Wall and inside no other Wall's band. */
function unpairedWallsOf(
  f: Geo,
  pairWalls: readonly Wall[],
  geos: ReadonlyMap<string, Geo>,
  defaults: WallDefaults,
): Wall[] {
  let gaps: [number, number][] = [[0, f.length]];
  for (const wall of pairWalls) {
    const i = wall.faceIds.indexOf(f.face.id);
    if (i >= 0) gaps = subtract(gaps, [wall.spans[i]!.fromMm, wall.spans[i]!.toMm]);
  }
  const box = boxOf(f.face);
  for (const wall of pairWalls) {
    if (gaps.length === 0) break;
    if (wall.faceIds.includes(f.face.id)) continue;
    // A Wall's band lies within its first face's box grown by the junction reach and its
    // thickness; a face nowhere near that box cannot run inside it. This keeps a drag over a
    // large plan from testing every face against every Wall in full (#71).
    const p = geos.get(wall.faceIds[0]!);
    if (p !== undefined && !boxesMeet(box, boxOf(p.face), JUNCTION_REACH_MM + wall.thicknessMm)) continue;
    const inside = insideBand(f, wall, geos);
    if (inside !== null) gaps = subtract(gaps, inside);
  }
  return gaps
    .filter(([lo, hi]) => hi - lo > EPS_MM)
    .map(([lo, hi]) => {
      const span = spanOn(f, lo, hi);
      return {
        id: wallId([f.face.id], span),
        faceIds: [f.face.id],
        spans: [span],
        thicknessMm: defaults.thicknessMm,
        heightMm: defaults.heightMm,
        material: "",
        pinned: true,
      };
    });
}

const sameWall = (a: Wall, b: Wall) =>
  a.thicknessMm === b.thicknessMm &&
  a.faceIds.join() === b.faceIds.join() &&
  a.spans.every((s, i) => s.fromMm === b.spans[i]?.fromMm && s.toMm === b.spans[i]?.toMm);

/**
 * Re-pair the Walls after an edit changed some Wall faces (added, moved or removed them). Walls
 * are Pinned: only the two-face Walls of the changed faces and of the faces whose nearest partner
 * they could change are paired again; every other Wall stays as it was. The unpaired stretches of
 * the Levels involved are worked out again. A re-paired Wall with the same ID keeps its height,
 * material and pinned flag (and, with one face, its thickness).
 *
 * `before` is the Plan the edit started from (where moved and removed faces were), `after` the
 * Plan with the faces changed; its `walls` are still those of `before`. Returns `after` with
 * its Walls updated, or `after` itself when they did not change.
 */
export function pairWalls(before: Plan, after: Plan, changedFaceIds: Iterable<string>): Plan {
  const changed = new Set(changedFaceIds);
  if (changed.size === 0) return after;
  const levelOfFace = new Map<string, string>();
  for (const f of [...before.wallFaces, ...after.wallFaces]) levelOfFace.set(f.id, f.levelId);
  const levels = new Set([...changed].flatMap((id) => levelOfFace.get(id) ?? []));
  const old = new Map(after.walls.map((w) => [w.id, w]));
  const levelOfWall = (w: Wall) => levelOfFace.get(w.faceIds[0]);

  const next: Wall[] = after.walls.filter((w) => !levels.has(levelOfWall(w) ?? ""));
  for (const levelId of levels) {
    const level = after.levels.find((l) => l.id === levelId);
    const defaults = {
      heightMm: level?.ceilingHeightMm ?? after.defaults.ceilingHeightMm,
      thicknessMm: after.defaults.wallThicknessMm,
    };
    const now = new LevelFaces(after.wallFaces.filter((f) => f.levelId === levelId));
    const was = new LevelFaces(before.wallFaces.filter((f) => f.levelId === levelId));

    // The faces whose nearest partners may have changed: the changed faces and their candidates,
    // where they are now and where they were.
    const touched = new Set<string>();
    for (const id of changed) {
      touched.add(id);
      if (now.geos.has(id)) for (const c of now.candidates(id)) touched.add(c.g.face.id);
      if (was.geos.has(id)) for (const c of was.candidates(id)) touched.add(c.g.face.id);
    }

    const kept = after.walls.filter(
      (w) =>
        w.faceIds.length === 2 &&
        levelOfWall(w) === levelId &&
        w.faceIds.every((id) => now.geos.has(id) && !touched.has(id)),
    );
    const fresh: Wall[] = [];
    const seen = new Set<string>();
    for (const id of touched) {
      if (!now.geos.has(id)) continue;
      for (const run of now.runsOf(id)) {
        const partner = run.winner?.g.face.id;
        if (partner === undefined) continue;
        // In wallId's order, so a Wall's ID and its first face agree.
        const [first, second] = [id, partner].sort() as [string, string];
        const key = `${first}\n${second}`;
        if (seen.has(key)) continue;
        seen.add(key);
        fresh.push(...pairWallsOf(now, now.geos.get(first)!, now.geos.get(second)!, defaults));
      }
    }
    const paired = [...kept, ...fresh];
    const unpaired = [...now.geos.values()].flatMap((f) => unpairedWallsOf(f, paired, now.geos, defaults));

    const levelWalls = [
      ...kept,
      ...[...fresh, ...unpaired].map((wall) => {
        const prior = old.get(wall.id);
        if (prior === undefined) return wall;
        if (sameWall(prior, wall)) return prior;
        const { heightMm, material, pinned } = prior;
        const thicknessMm = wall.faceIds.length === 1 ? prior.thicknessMm : wall.thicknessMm;
        return { ...wall, heightMm, material, pinned, thicknessMm };
      }),
    ];
    next.push(...levelWalls.sort(compareWalls));
  }

  const unchanged = next.length === after.walls.length && next.every((w) => old.get(w.id) === w);
  if (unchanged) return after;
  return { ...after, walls: next };
}

function compareWalls(a: Wall, b: Wall): number {
  return (
    compareIds(a.faceIds[0], b.faceIds[0]) ||
    a.spans[0].fromMm - b.spans[0].fromMm ||
    compareIds(a.faceIds[1] ?? "", b.faceIds[1] ?? "")
  );
}
