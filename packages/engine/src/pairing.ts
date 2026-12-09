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
/**
 * An unpaired stretch this short is a sliver, not a Wall: at the corner of a slightly slanted
 * Wall, whose thickness drifts along it, whole-millimetre corner points can leave one (#249).
 */
const SLIVER_MM = 3;
/** How far past the end of a Wall's band its strip still holds a corner or T-junction stretch. */
const JUNCTION_REACH_MM = MAX_WALL_THICKNESS_MM;

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
const along = (a: Vec, u: Vec, t: number): Vec => ({ x: a.x + u.x * t, y: a.y + u.y * t });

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

interface Geo {
  face: WallFace;
  /** Unit direction from a to b. */
  u: Vec;
  length: number;
  box: Box;
}

/** A face object that several Plans share (the frames of a drag) is worked out once. */
const geoCache = new WeakMap<WallFace, Geo>();

function geoOf(face: WallFace): Geo {
  let geo = geoCache.get(face);
  if (geo === undefined) {
    const d = sub(face.b, face.a);
    const length = Math.hypot(d.x, d.y);
    const u = length === 0 ? { x: 1, y: 0 } : { x: d.x / length, y: d.y / length };
    geo = { face, length, u, box: boxOf(face) };
    geoCache.set(face, geo);
  }
  return geo;
}

/** A grid cell's side in mm: about a room's, so a face or a Wall's band lies in a few cells. */
const CELL_MM = 2000;
/** A box over more cells than this is kept aside, and every lookup looks at it. */
const MAX_CELLS = 256;

/** Things with a box, by the grid cells their box covers, to find those near a box quickly. */
class Grid<T> {
  private readonly cells = new Map<number, T[]>();
  private readonly wide: T[] = [];

  add(box: Box, item: T): void {
    const [cx0, cy0, cx1, cy1] = cellsOf(box, 0);
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > MAX_CELLS) {
      this.wide.push(item);
      return;
    }
    for (let cx = cx0; cx <= cx1; cx++)
      for (let cy = cy0; cy <= cy1; cy++) {
        const key = cellKey(cx, cy);
        const list = this.cells.get(key);
        if (list === undefined) this.cells.set(key, [item]);
        else list.push(item);
      }
  }

  /** Adds to `out` every item whose box may meet `box` grown by `margin` (and a few that do not). */
  near(box: Box, margin: number, out: Set<T>): void {
    for (const item of this.wide) out.add(item);
    const [cx0, cy0, cx1, cy1] = cellsOf(box, margin);
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > this.cells.size) {
      for (const list of this.cells.values()) for (const item of list) out.add(item);
      return;
    }
    for (let cx = cx0; cx <= cx1; cx++)
      for (let cy = cy0; cy <= cy1; cy++)
        for (const item of this.cells.get(cellKey(cx, cy)) ?? []) out.add(item);
  }
}

const cellsOf = (box: Box, margin: number): [number, number, number, number] => [
  Math.floor((box.x0 - margin) / CELL_MM),
  Math.floor((box.y0 - margin) / CELL_MM),
  Math.floor((box.x1 + margin) / CELL_MM),
  Math.floor((box.y1 + margin) / CELL_MM),
];
/** Distinct for cells within about 65 km of the origin; beyond, cells share keys, which only finds more. */
const cellKey = (cx: number, cy: number) => (cx + 0x8000) * 0x10000 + (cy + 0x8000);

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

/**
 * How far a candidate's box can lie from the face's box: the largest thickness, measured square
 * to a face that may run up to PARALLEL off the candidate's direction.
 */
const CANDIDATE_REACH_MM = MAX_WALL_THICKNESS_MM / Math.sqrt(1 - PARALLEL ** 2) + EPS_MM;

/**
 * The faces of one Level, by a grid of their boxes, with their candidates and runs worked out on
 * demand. A Level that differs from another in a few faces (a drag's frame from the Plan the
 * drag started on) shares that one's grid and keeps its few changed faces aside.
 */
class LevelFaces {
  readonly geos: Map<string, Geo>;
  /** The Level that owns the grid: this one, or the one it was built on. */
  private readonly root: LevelFaces;
  private readonly grid: Grid<Geo>;
  /** The faces of the root's grid that are not this Level's faces (moved or removed since). */
  private readonly hidden: ReadonlySet<string>;
  /** This Level's faces that are not in the root's grid (added or moved since). */
  private readonly extra: readonly Geo[];
  private readonly cands = new Map<string, Candidate[]>();
  private readonly runs = new Map<string, Run[]>();

  constructor(faces: readonly WallFace[], base?: LevelFaces) {
    this.geos = new Map(faces.map((f) => [f.id, geoOf(f)]));
    const root = base?.root;
    if (root !== undefined) {
      const extra = [...this.geos.values()].filter((g) => root.geos.get(g.face.id) !== g);
      const hidden = new Set<string>();
      for (const [id, g] of root.geos) if (this.geos.get(id) !== g) hidden.add(id);
      if (extra.length + hidden.size <= Math.max(32, this.geos.size / 16)) {
        this.root = root;
        this.grid = root.grid;
        this.hidden = hidden;
        this.extra = extra;
        return;
      }
    }
    this.root = this;
    this.grid = new Grid();
    for (const g of this.geos.values()) this.grid.add(g.box, g);
    this.hidden = new Set();
    this.extra = [];
  }

  /** The faces whose box meets `box` grown by `margin`. */
  near(box: Box, margin: number): Geo[] {
    const found = new Set<Geo>();
    this.grid.near(box, margin, found);
    const out: Geo[] = [];
    for (const g of found) if (!this.hidden.has(g.face.id) && boxesMeet(g.box, box, margin)) out.push(g);
    for (const g of this.extra) if (boxesMeet(g.box, box, margin)) out.push(g);
    return out;
  }

  candidates(id: string): Candidate[] {
    let list = this.cands.get(id);
    if (list === undefined) {
      const f = this.geos.get(id)!;
      list = this.near(f.box, CANDIDATE_REACH_MM).flatMap((g) => candidate(f, g) ?? []);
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

/**
 * The faces of a Level depend only on the Plan's Wall faces: the Plans of one drag (and the Plan
 * it started on) share that array or most of its faces, and so share the work.
 */
const levelCache = new WeakMap<Plan["wallFaces"], Map<string, LevelFaces>>();

function levelFaces(wallFaces: Plan["wallFaces"], levelId: string, base?: LevelFaces): LevelFaces {
  let levels = levelCache.get(wallFaces);
  if (levels === undefined) levelCache.set(wallFaces, (levels = new Map()));
  let level = levels.get(levelId);
  if (level === undefined) {
    level = new LevelFaces(
      wallFaces.filter((f) => f.levelId === levelId),
      base,
    );
    levels.set(levelId, level);
  }
  return level;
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

/**
 * The two-face Walls of a Level, by their faces and by the box their band can reach into (the
 * first face's box grown by the junction reach and the Wall's thickness).
 */
class PairIndex {
  private readonly byFace = new Map<string, Wall[]>();
  private readonly grid = new Grid<Wall>();

  constructor(pairs: readonly Wall[], geos: ReadonlyMap<string, Geo>) {
    for (const wall of pairs) {
      for (const id of wall.faceIds) {
        const list = this.byFace.get(id);
        if (list === undefined) this.byFace.set(id, [wall]);
        else list.push(wall);
      }
      // A Wall whose first face is gone has no band (insideBand); it only holds its faces' spans.
      const p = geos.get(wall.faceIds[0]);
      if (p !== undefined) this.grid.add(grown(p.box, JUNCTION_REACH_MM + wall.thicknessMm), wall);
    }
  }

  /** The Walls the face is in. */
  of(id: string): readonly Wall[] {
    return this.byFace.get(id) ?? [];
  }

  /** The Walls whose band the face may run inside: a face nowhere near one cannot (#71). */
  near(f: Geo): Iterable<Wall> {
    const found = new Set<Wall>();
    this.grid.near(f.box, 0, found);
    return found;
  }
}

const grown = (b: Box, margin: number): Box => ({
  x0: b.x0 - margin,
  y0: b.y0 - margin,
  x1: b.x1 + margin,
  y1: b.y1 + margin,
});

/** The one-face Walls of a face: its stretches in no two-face Wall and inside no other Wall's band. */
function unpairedWallsOf(
  f: Geo,
  pairs: PairIndex,
  geos: ReadonlyMap<string, Geo>,
  defaults: WallDefaults,
): Wall[] {
  let gaps: [number, number][] = [[0, f.length]];
  for (const wall of pairs.of(f.face.id)) {
    const i = wall.faceIds.indexOf(f.face.id);
    gaps = subtract(gaps, [wall.spans[i]!.fromMm, wall.spans[i]!.toMm]);
  }
  for (const wall of pairs.near(f)) {
    if (gaps.length === 0) break;
    if (wall.faceIds.includes(f.face.id)) continue;
    // A Wall's band lies within its first face's box grown by the junction reach and its thickness.
    const p = geos.get(wall.faceIds[0])!;
    if (!boxesMeet(f.box, p.box, JUNCTION_REACH_MM + wall.thicknessMm)) continue;
    const inside = insideBand(f, wall, geos);
    if (inside !== null) gaps = subtract(gaps, inside);
  }
  return gaps
    .filter(([lo, hi]) => hi - lo > SLIVER_MM)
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

const sameStretches = (a: Wall, b: Wall | undefined) =>
  b !== undefined &&
  a.id === b.id &&
  a.spans.every((s, i) => s.fromMm === b.spans[i]?.fromMm && s.toMm === b.spans[i]?.toMm);

/** The one-face Walls among `walls`, by their face. */
function oneFaceWallsByFace(walls: readonly Wall[]): Map<string, Wall[]> {
  const byFace = new Map<string, Wall[]>();
  for (const wall of walls) {
    if (wall.faceIds.length !== 1) continue;
    const list = byFace.get(wall.faceIds[0]);
    if (list === undefined) byFace.set(wall.faceIds[0], [wall]);
    else list.push(wall);
  }
  return byFace;
}

/**
 * The Levels on which a Walls array's one-face Walls are what pairing makes of its two-face Walls
 * and a Wall faces array, as pairWalls' own results are. Only there may an edit keep the one-face
 * Walls of the faces it does not come near; Walls from anywhere else (a file, a migration, an edit
 * that rewrote them) are checked once (isSettled) before an edit relies on them.
 */
const settled = new WeakMap<Plan["walls"], WeakMap<Plan["wallFaces"], Map<string, boolean>>>();

/** Whether each Level checked so far is settled, for a Walls array and a Wall faces array. */
function settledLevels(walls: Plan["walls"], wallFaces: Plan["wallFaces"]): Map<string, boolean> {
  let byFaces = settled.get(walls);
  if (byFaces === undefined) settled.set(walls, (byFaces = new WeakMap()));
  let levels = byFaces.get(wallFaces);
  if (levels === undefined) byFaces.set(wallFaces, (levels = new Map()));
  return levels;
}

/** Whether a Level's one-face Walls are exactly the unpaired stretches of its faces, given its two-face Walls. */
function isSettled(levelWalls: readonly Wall[], level: LevelFaces, defaults: WallDefaults): boolean {
  const oneFace = oneFaceWallsByFace(levelWalls);
  for (const id of oneFace.keys()) if (!level.geos.has(id)) return false;
  const pairs = new PairIndex(
    levelWalls.filter((w) => w.faceIds.length === 2),
    level.geos,
  );
  for (const f of level.geos.values()) {
    const want = unpairedWallsOf(f, pairs, level.geos, defaults);
    const have = oneFace.get(f.face.id) ?? [];
    if (want.length !== have.length || want.some((w, i) => !sameStretches(w, have[i]))) return false;
  }
  return true;
}

/**
 * The faces whose unpaired stretches an edit may have changed: the changed faces, the faces of
 * every two-face Wall that went or came (or moved), and every face that comes near such a Wall's
 * band, where it was or where it is now. Every other face keeps its one-face Walls.
 */
function facesToRepair(
  changed: ReadonlySet<string>,
  gone: readonly Wall[],
  came: readonly Wall[],
  was: LevelFaces,
  now: LevelFaces,
): Set<string> {
  const repair = new Set<string>();
  for (const id of changed) repair.add(id);
  const around = (walls: readonly Wall[], level: LevelFaces) => {
    for (const wall of walls) {
      for (const id of wall.faceIds) repair.add(id);
      const p = level.geos.get(wall.faceIds[0]);
      if (p === undefined) continue;
      for (const g of now.near(p.box, JUNCTION_REACH_MM + wall.thicknessMm)) repair.add(g.face.id);
    }
  };
  around(gone, was);
  around(came, now);
  return repair;
}

/**
 * Re-pair the Walls after an edit changed some Wall faces (added, moved or removed them). Walls
 * are Pinned: only the two-face Walls of the changed faces and of the faces whose nearest partner
 * they could change are paired again; every other Wall stays as it was. The unpaired stretches are
 * worked out again for the faces those Walls (and the changed faces) can reach; the other faces
 * keep their one-face Walls. A re-paired Wall with the same ID keeps its height, material and
 * pinned flag (and, with one face, its thickness).
 *
 * `before` is the Plan the edit started from (where moved and removed faces were), `after` the
 * Plan with the faces changed; its `walls` are still those of `before`. Returns `after` with
 * its Walls updated, or `after` itself when they did not change.
 *
 * The Walls come out as pairing every face again from nothing would make them
 * (test/pairing-incremental.test.ts checks it), but a drag's frames over a large plan only pay
 * for the faces near the drag (#101).
 */
export function pairWalls(before: Plan, after: Plan, changedFaceIds: Iterable<string>): Plan {
  const changed = new Set(changedFaceIds);
  if (changed.size === 0) return after;
  const levelOfFace = new Map<string, string>();
  for (const f of before.wallFaces) levelOfFace.set(f.id, f.levelId);
  for (const f of after.wallFaces) levelOfFace.set(f.id, f.levelId);
  const levels = new Set([...changed].flatMap((id) => levelOfFace.get(id) ?? []));
  const old = new Map(after.walls.map((w) => [w.id, w]));
  const levelOfWall = (w: Wall) => levelOfFace.get(w.faceIds[0]);
  const settledBefore = settledLevels(after.walls, before.wallFaces);

  const next: Wall[] = after.walls.filter((w) => !levels.has(levelOfWall(w) ?? ""));
  for (const levelId of levels) {
    const level = after.levels.find((l) => l.id === levelId);
    const defaults = {
      heightMm: level?.ceilingHeightMm ?? after.defaults.ceilingHeightMm,
      thicknessMm: after.defaults.wallThicknessMm,
    };
    const was = levelFaces(before.wallFaces, levelId);
    const now = levelFaces(after.wallFaces, levelId, was);
    const levelWalls = after.walls.filter((w) => levelOfWall(w) === levelId);

    // The faces whose nearest partners may have changed: the changed faces and their candidates,
    // where they are now and where they were.
    const touched = new Set<string>();
    for (const id of changed) {
      touched.add(id);
      if (now.geos.has(id)) for (const c of now.candidates(id)) touched.add(c.g.face.id);
      if (was.geos.has(id)) for (const c of was.candidates(id)) touched.add(c.g.face.id);
    }

    const kept = levelWalls.filter(
      (w) => w.faceIds.length === 2 && w.faceIds.every((id) => now.geos.has(id) && !touched.has(id)),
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
    const pairs = new PairIndex([...kept, ...fresh], now.geos);

    let isKnown = settledBefore.get(levelId);
    if (isKnown === undefined) settledBefore.set(levelId, (isKnown = isSettled(levelWalls, was, defaults)));
    let unpaired: Wall[];
    if (isKnown) {
      // A two-face Wall that came out the same, on faces that did not move, changes no stretch.
      const keptSet = new Set(kept);
      const freshById = new Map(fresh.map((w) => [w.id, w]));
      const goneById = new Map(
        levelWalls.filter((w) => w.faceIds.length === 2 && !keptSet.has(w)).map((w) => [w.id, w]),
      );
      const same = (w: Wall, other: Wall | undefined) =>
        other !== undefined && sameWall(w, other) && !w.faceIds.some((id) => changed.has(id));
      const repair = facesToRepair(
        changed,
        [...goneById.values()].filter((w) => !same(w, freshById.get(w.id))),
        fresh.filter((w) => !same(w, goneById.get(w.id))),
        was,
        now,
      );
      const oneFace = oneFaceWallsByFace(levelWalls);
      unpaired = [...now.geos.values()].flatMap((f) =>
        repair.has(f.face.id)
          ? unpairedWallsOf(f, pairs, now.geos, defaults)
          : (oneFace.get(f.face.id) ?? []),
      );
    } else {
      unpaired = [...now.geos.values()].flatMap((f) => unpairedWallsOf(f, pairs, now.geos, defaults));
    }

    const paired = [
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
    next.push(...paired.sort(compareWalls));
  }

  const unchanged = next.length === after.walls.length && next.every((w) => old.get(w.id) === w);
  const result = unchanged ? after : { ...after, walls: next };
  // Paired here, or (on the other Levels, whose faces did not change) as settled as before.
  const settledAfter = settledLevels(result.walls, after.wallFaces);
  for (const [levelId, isKnown] of settledBefore)
    if (isKnown && !levels.has(levelId)) settledAfter.set(levelId, true);
  for (const levelId of levels) settledAfter.set(levelId, true);
  return result;
}

function compareWalls(a: Wall, b: Wall): number {
  return (
    compareIds(a.faceIds[0], b.faceIds[0]) ||
    a.spans[0].fromMm - b.spans[0].fromMm ||
    compareIds(a.faceIds[1] ?? "", b.faceIds[1] ?? "")
  );
}
