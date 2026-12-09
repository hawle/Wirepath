import { compareIds, nextId } from "./ids.ts";
import type { Plan } from "./schema.ts";

/*
 * Rooms from Wall faces (#27). A room is the smallest closed loop of inner Wall faces and Room
 * dividers around a point. The lines of a Level are cut where they meet (a partition ending
 * mid-face, lines crossing), which makes a planar graph; its faces are the candidate rooms. The
 * loop around a point is the smallest graph face that holds it, and every closed loop lying loose
 * inside it (a room inside a room, a column) is a hole in it.
 *
 * A Wall face is inner when one of its sides, other than the side of a face it is paired with,
 * faces an enclosed region: the inner faces of the outer Walls, both faces of a partition, and
 * every face of a single-line drawing. The outer faces of the outer Walls face the Outdoor area
 * and the Wall band, so they are never part of a room: a gap in the inner faces stays a gap.
 *
 * `retraceRooms` runs inside every edit that adds, moves or removes Wall faces or Room dividers,
 * after the Walls are paired (`pairWalls`): every room traces its loop again from a point inside
 * its old polygon, and a room cut into several loops splits. Rooms that come to share one loop
 * wait for `mergeRooms` (see `roomMerges`).
 */

type Space = Plan["spaces"][number];
type RoomSpace = Extract<Space, { kind: "room" | "attic" }>;
interface Vec {
  x: number;
  y: number;
}

/** A room's polygon: an outline with the rooms inside it cut out as holes. Whole mm. */
export interface Region {
  outline: Vec[];
  holes: Vec[][];
}

/** What lies around a point, for making a room there. */
export type RoomLoop =
  /** A closed loop: the region a room there would have. */
  | { kind: "loop"; region: Region }
  /** Between the two faces of a Wall: never a room. */
  | { kind: "wall"; wallId: string }
  /** No loop closes around the point; the free ends of the lines nearest to it show the gap. */
  | { kind: "open"; freeEnds: Vec[] };

/** Line ends this close to another line (or to another end) meet it. */
export const JOIN_TOLERANCE_MM = 5;
/** How far beside a face its sides are probed, clear of the joining tolerance. */
const PROBE_MM = 3 * JOIN_TOLERANCE_MM;
/** Regions smaller than this, in mm², are slivers (a line drawn back on itself), not rooms. */
const MIN_AREA_MM2 = 1;

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function signedArea(ring: readonly Vec[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) sum += cross(ring[i]!, ring[(i + 1) % ring.length]!);
  return sum / 2;
}

/** Even-odd: whether `p` is inside the ring (a ring walked twice along a spike cancels out). */
function insideRing(ring: readonly Vec[], p: Vec): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Whether `p` is inside a region: inside its outline and in none of its holes. */
export function regionContains(region: Region, p: Vec): boolean {
  return insideRing(region.outline, p) && !region.holes.some((hole) => insideRing(hole, p));
}

/** The distance from `p` to the segment a–b, and how far along it (0..1) the nearest point is. */
function toSegment(p: Vec, a: Vec, b: Vec): { d: number; t: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return { d: dist(p, lerp(a, b, t)), t };
}

/* ---------- The planar graph of a set of lines ---------- */

interface Segment {
  a: Vec;
  b: Vec;
}

interface Cycle {
  /** Vertex indices in walking order, the region on the left. */
  vs: number[];
  ring: Vec[];
  area: number;
  component: number;
  box: { minX: number; minY: number; maxX: number; maxY: number };
}

/** Packs two vertex indices (or grid cells) into one number key. */
const HALF_EDGES = 2 ** 24;
const cellKey = (cx: number, cy: number) => cx * HALF_EDGES + cy;

/** A uniform grid cell size for finding lines near each other, in mm. */
const CELL_MM = 2000;

/** The pairs of lines (by index, i < j) whose boxes, grown by `margin`, overlap. */
function nearbyPairs(segs: readonly Segment[], margin: number): [number, number][] {
  const boxes = segs.map((s) => ({
    minX: Math.min(s.a.x, s.b.x) - margin,
    minY: Math.min(s.a.y, s.b.y) - margin,
    maxX: Math.max(s.a.x, s.b.x) + margin,
    maxY: Math.max(s.a.y, s.b.y) + margin,
  }));
  const cells = new Map<string, number[]>();
  boxes.forEach((b, i) => {
    for (let cx = Math.floor(b.minX / CELL_MM); cx <= Math.floor(b.maxX / CELL_MM); cx++) {
      for (let cy = Math.floor(b.minY / CELL_MM); cy <= Math.floor(b.maxY / CELL_MM); cy++) {
        const key = `${cx} ${cy}`;
        const list = cells.get(key);
        if (list === undefined) cells.set(key, [i]);
        else list.push(i);
      }
    }
  });
  const seen = new Set<number>();
  const pairs: [number, number][] = [];
  for (const list of cells.values()) {
    for (let m = 0; m < list.length; m++) {
      for (let n = m + 1; n < list.length; n++) {
        const [i, j] = list[m]! < list[n]! ? [list[m]!, list[n]!] : [list[n]!, list[m]!];
        const key = i * segs.length + j;
        if (seen.has(key)) continue;
        seen.add(key);
        const [bi, bj] = [boxes[i]!, boxes[j]!];
        if (bi.minX > bj.maxX || bj.minX > bi.maxX || bi.minY > bj.maxY || bj.minY > bi.maxY) continue;
        pairs.push([i, j]);
      }
    }
  }
  return pairs;
}

/**
 * The lines cut where they meet, as a planar graph, and every cycle of it: the boundary walk of
 * each graph face. Bounded faces are walked with a positive area; the outside of each connected
 * part with a negative (or, for a part with no loop, zero) area.
 */
class Graph {
  readonly vertices: Vec[] = [];
  /** Neighbours of each vertex, sorted by angle. */
  readonly neighbours: number[][] = [];
  readonly cycles: Cycle[] = [];
  /** Per connected part: its outside walk. */
  readonly outsides = new Map<number, Cycle>();
  /** Component of each vertex. */
  readonly componentOf: number[] = [];
  private readonly grid = new Map<number, number[]>();

  constructor(input: readonly Segment[]) {
    const tol = JOIN_TOLERANCE_MM;
    const segs = input.filter((s) => dist(s.a, s.b) > tol).map((s) => ({ a: s.a, b: s.b }));
    const pairs = nearbyPairs(segs, tol);
    const inner = (t: number, length: number) => t * length > tol && (1 - t) * length > tol;

    // An end close to another line's middle lands on that line: a T-junction.
    const snaps = new Map<Vec, { d: number; at: Vec }>();
    for (const [i, j] of pairs) {
      for (const [s, o] of [
        [segs[i]!, segs[j]!],
        [segs[j]!, segs[i]!],
      ] as const) {
        const length = dist(o.a, o.b);
        for (const end of [s.a, s.b]) {
          const { d, t } = toSegment(end, o.a, o.b);
          if (d === 0 || d > tol || !inner(t, length)) continue;
          const best = snaps.get(end);
          if (best === undefined || d < best.d) snaps.set(end, { d, at: lerp(o.a, o.b, t) });
        }
      }
    }
    for (const s of segs) {
      s.a = snaps.get(s.a)?.at ?? s.a;
      s.b = snaps.get(s.b)?.at ?? s.b;
    }

    // Where each line is cut: at the ends of others on it and where lines cross.
    const cuts = segs.map(() => [0, 1]);
    for (const [i, j] of pairs) {
      const [s, o] = [segs[i]!, segs[j]!];
      const [ls, lo] = [dist(s.a, s.b), dist(o.a, o.b)];
      for (const [line, cutsOf, length, other] of [
        [s, cuts[i]!, ls, o],
        [o, cuts[j]!, lo, s],
      ] as const) {
        for (const end of [other.a, other.b]) {
          const { d, t } = toSegment(end, line.a, line.b);
          if (d <= tol && inner(t, length)) cutsOf.push(t);
        }
      }
      const r = sub(s.b, s.a);
      const q = sub(o.b, o.a);
      const denom = cross(r, q);
      if (Math.abs(denom) < 1e-9) continue;
      const t = cross(sub(o.a, s.a), q) / denom;
      const u = cross(sub(o.a, s.a), r) / denom;
      if (t > 0 && t < 1 && u > 0 && u < 1 && inner(t, ls) && inner(u, lo)) {
        cuts[i]!.push(t);
        cuts[j]!.push(u);
      }
    }

    // Vertices: ends first, so a joined corner keeps a drawn end's position.
    for (const s of segs) {
      this.vertex(s.a);
      this.vertex(s.b);
    }
    const edges = new Set<number>();
    const adjacency: Set<number>[] = [];
    segs.forEach((s, i) => {
      const ids = [...new Set(cuts[i])].sort((m, n) => m - n).map((t) => this.vertex(lerp(s.a, s.b, t)));
      for (let k = 0; k + 1 < ids.length; k++) {
        const [u, w] = [ids[k]!, ids[k + 1]!];
        if (u === w) continue;
        const key = u < w ? u * HALF_EDGES + w : w * HALF_EDGES + u;
        if (edges.has(key)) continue;
        edges.add(key);
        (adjacency[u] ??= new Set()).add(w);
        (adjacency[w] ??= new Set()).add(u);
      }
    });
    this.vertices.forEach((v, i) => {
      const angle = (n: number) => Math.atan2(this.vertices[n]!.y - v.y, this.vertices[n]!.x - v.x);
      this.neighbours[i] = [...(adjacency[i] ?? [])].sort((m, n) => angle(m) - angle(n));
    });

    // Connected parts.
    let component = 0;
    for (let i = 0; i < this.vertices.length; i++) {
      if (this.componentOf[i] !== undefined) continue;
      const stack = [i];
      this.componentOf[i] = component;
      while (stack.length > 0) {
        for (const n of this.neighbours[stack.pop()!]!) {
          if (this.componentOf[n] !== undefined) continue;
          this.componentOf[n] = component;
          stack.push(n);
        }
      }
      component++;
    }

    // Walk every half-edge once: arriving at v from u, leave by the edge just clockwise of v→u.
    const seen = new Set<number>();
    for (let u = 0; u < this.vertices.length; u++) {
      for (const w of this.neighbours[u]!) {
        if (seen.has(u * HALF_EDGES + w)) continue;
        const vs: number[] = [];
        let [from, to] = [u, w];
        while (!seen.has(from * HALF_EDGES + to)) {
          seen.add(from * HALF_EDGES + to);
          vs.push(from);
          const around = this.neighbours[to]!;
          const back = around.indexOf(from);
          const next = around[(back - 1 + around.length) % around.length]!;
          [from, to] = [to, next];
        }
        const ring = vs.map((i) => this.vertices[i]!);
        const xs = ring.map((p) => p.x);
        const ys = ring.map((p) => p.y);
        const cycle: Cycle = {
          vs,
          ring,
          area: signedArea(ring),
          component: this.componentOf[u]!,
          box: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
        };
        this.cycles.push(cycle);
        const outside = this.outsides.get(cycle.component);
        if (outside === undefined || cycle.area < outside.area) this.outsides.set(cycle.component, cycle);
      }
    }
  }

  /** The vertex at `p`, or a new one; vertices closer than the tolerance are one. */
  private vertex(p: Vec): number {
    const tol = JOIN_TOLERANCE_MM;
    const [cx, cy] = [Math.floor(p.x / tol), Math.floor(p.y / tol)];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of this.grid.get(cellKey(cx + dx, cy + dy)) ?? []) {
          if (dist(this.vertices[i]!, p) <= tol) return i;
        }
      }
    }
    const i = this.vertices.length;
    this.vertices.push(p);
    const key = cellKey(cx, cy);
    const list = this.grid.get(key);
    if (list === undefined) this.grid.set(key, [i]);
    else list.push(i);
    return i;
  }

  /** The smallest bounded face walk around `p` (skipping one connected part), or null outside all. */
  faceAround(p: Vec, skipComponent = -1): Cycle | null {
    let best: Cycle | null = null;
    for (const c of this.cycles) {
      if (c.area <= MIN_AREA_MM2 || c.component === skipComponent) continue;
      if (p.x < c.box.minX || p.x > c.box.maxX || p.y < c.box.minY || p.y > c.box.maxY) continue;
      if ((best === null || c.area < best.area) && insideRing(c.ring, p)) best = c;
    }
    return best;
  }

  /** The loose closed loops lying directly inside the bounded face walk `face`. */
  holesOf(face: Cycle): Cycle[] {
    const holes: Cycle[] = [];
    for (const [component, outside] of this.outsides) {
      if (component === face.component || -outside.area <= MIN_AREA_MM2) continue;
      if (this.faceAround(outside.ring[0]!, component) === face) holes.push(outside);
    }
    return holes;
  }

  /** The ends of lines meeting nothing, in the connected part nearest to `p`. */
  freeEndsNear(p: Vec): Vec[] {
    let nearest = Infinity;
    let component = -1;
    for (let u = 0; u < this.vertices.length; u++) {
      for (const w of this.neighbours[u]!) {
        const { d } = toSegment(p, this.vertices[u]!, this.vertices[w]!);
        if (d < nearest) [nearest, component] = [d, this.componentOf[u]!];
      }
    }
    return this.vertices.flatMap((v, i) =>
      this.componentOf[i] === component && this.neighbours[i]!.length === 1 ? [roundPoint(v)] : [],
    );
  }
}

const roundPoint = (p: Vec): Vec => ({ x: Math.round(p.x), y: Math.round(p.y) });

/**
 * A face walk as a clean ring of whole-mm corners: spikes (a dangling line walked out and back)
 * and corners in the middle of a straight edge (where a line was cut) removed, walked with a
 * positive area and starting at its lowest x, then y. Null when nothing with an area is left.
 */
function cleanRing(vs: readonly number[], vertices: readonly Vec[]): Vec[] | null {
  const ids = [...vs];
  let changed = true;
  while (changed && ids.length >= 3) {
    changed = false;
    for (let i = 0; i < ids.length; i++) {
      const n = ids.length;
      if (ids[(i - 1 + n) % n] !== ids[(i + 1) % n]) continue;
      // u, spike, u: drop the spike and one u.
      const drop = [i, (i + 1) % n].sort((m, k) => k - m);
      for (const d of drop) ids.splice(d, 1);
      changed = true;
      break;
    }
  }
  let ring = ids.map((i) => roundPoint(vertices[i]!));
  ring = ring.filter((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return p.x !== q.x || p.y !== q.y;
  });
  changed = true;
  while (changed && ring.length >= 3) {
    changed = false;
    for (let i = 0; i < ring.length; i++) {
      const prev = ring[(i - 1 + ring.length) % ring.length]!;
      const next = ring[(i + 1) % ring.length]!;
      const { d } = toSegment(ring[i]!, prev, next);
      if (d > 0.75) continue;
      ring.splice(i, 1);
      changed = true;
      break;
    }
  }
  if (ring.length < 3 || Math.abs(signedArea(ring)) <= MIN_AREA_MM2) return null;
  if (signedArea(ring) < 0) ring.reverse();
  let start = 0;
  ring.forEach((p, i) => {
    const s = ring[start]!;
    if (p.x < s.x || (p.x === s.x && p.y < s.y)) start = i;
  });
  return [...ring.slice(start), ...ring.slice(0, start)];
}

/* ---------- One Level's rooms ---------- */

type Wall = Plan["walls"][number];
type WallFace = Plan["wallFaces"][number];

/** The band of a Wall of two faces: the quadrilateral between them over their spans. */
function bandOf(wall: Wall, faces: ReadonlyMap<string, WallFace>): Vec[] | null {
  if (wall.faceIds.length !== 2) return null;
  const [f, g] = wall.faceIds.map((id) => faces.get(id));
  if (f === undefined || g === undefined) return null;
  const at = (face: WallFace, mm: number) => {
    const length = dist(face.a, face.b);
    return length === 0 ? face.a : lerp(face.a, face.b, mm / length);
  };
  const [sf, sg] = [wall.spans[0], wall.spans[1]!];
  const [p0, p1, q0, q1] = [at(f, sf.fromMm), at(f, sf.toMm), at(g, sg.fromMm), at(g, sg.toMm)];
  return dist(p0, q0) + dist(p1, q1) <= dist(p0, q1) + dist(p1, q0) ? [p0, p1, q1, q0] : [p0, p1, q0, q1];
}

/** A traced loop: the graph face walk it came from (to tell rooms in one loop apart) and its region. */
interface Traced {
  face: Cycle;
  region: Region;
}

/** The lines of one Level of a Plan, ready to find loops in. */
class LevelRooms {
  /** The faces of the Level that face the Outdoor area and their Wall band only. */
  readonly outer: ReadonlySet<string>;
  private readonly loops: Graph;
  private readonly all: Graph;
  private readonly bands: { wallId: string; ring: Vec[] }[];

  constructor(plan: Plan, levelId: string) {
    const faces = plan.wallFaces.filter((f) => f.levelId === levelId);
    const faceById = new Map(faces.map((f) => [f.id, f]));
    const dividers = plan.roomDividers
      .filter((d) => d.levelId === levelId)
      .flatMap((d) => d.polyline.slice(1).map((b, i) => ({ a: d.polyline[i]!, b })));
    const levelWalls = plan.walls.filter((w) => w.faceIds.every((id) => faceById.has(id)));
    this.bands = levelWalls.flatMap((w) => {
      const ring = bandOf(w, faceById);
      return ring === null ? [] : [{ wallId: w.id, ring }];
    });

    this.all = new Graph([...faces, ...dividers]);
    // Each face's partner side(s): the side its Wall band is on.
    const partnerSides = new Map<string, Set<number>>();
    for (const w of levelWalls) {
      if (w.faceIds.length !== 2) continue;
      for (const [i, j] of [
        [0, 1],
        [1, 0],
      ] as const) {
        const f = faceById.get(w.faceIds[i]!)!;
        const g = faceById.get(w.faceIds[j]!)!;
        const side = Math.sign(cross(sub(f.b, f.a), sub(lerp(g.a, g.b, 0.5), f.a)));
        let sides = partnerSides.get(f.id);
        if (sides === undefined) partnerSides.set(f.id, (sides = new Set()));
        sides.add(side);
      }
    }
    /** Whether a stretch of a face faces an enclosed area on a side that is not its Wall band's. */
    const facesInside = (line: Segment, faceId: string): boolean => {
      const length = dist(line.a, line.b);
      if (length === 0) return false;
      const u = { x: (line.b.x - line.a.x) / length, y: (line.b.y - line.a.y) / length };
      // Off the exact middle, so a line meeting the face there does not hide the probe.
      const mid = lerp(line.a, line.b, 0.5 + 0.37 / length);
      const sides = [1, -1].filter((s) => !partnerSides.get(faceId)?.has(s));
      if (sides.length === 0) return true;
      return sides.some(
        (s) => this.all.faceAround({ x: mid.x - u.y * s * PROBE_MM, y: mid.y + u.x * s * PROBE_MM }) !== null,
      );
    };
    const inner = faces.filter((f) => facesInside(f, f.id));
    const innerIds = new Set(inner.map((f) => f.id));
    // Loops use each face only where it faces an enclosed area: split where other lines end on it.
    // A Wall running on past a wing faces a room along part of its length and the outside along
    // the rest; judged whole, by its middle, it would leave that room open.
    const lineEnds = [...faces.flatMap((f) => [f.a, f.b]), ...dividers.flatMap((d) => [d.a, d.b])];
    const innerLines = faces.flatMap((f): Segment[] => {
      const length = dist(f.a, f.b);
      if (length === 0) return [];
      const u = { x: (f.b.x - f.a.x) / length, y: (f.b.y - f.a.y) / length };
      const cuts = lineEnds
        .map((p) => ({ p, t: (p.x - f.a.x) * u.x + (p.y - f.a.y) * u.y }))
        .filter(
          ({ p, t }) =>
            t > JOIN_TOLERANCE_MM &&
            t < length - JOIN_TOLERANCE_MM &&
            Math.abs((p.x - f.a.x) * u.y - (p.y - f.a.y) * u.x) <= JOIN_TOLERANCE_MM,
        )
        .sort((m, n) => m.t - n.t)
        .filter(({ t }, i, all) => i === 0 || t - all[i - 1]!.t > JOIN_TOLERANCE_MM)
        .map(({ t }) => ({ x: f.a.x + u.x * t, y: f.a.y + u.y * t }));
      if (cuts.length === 0) return innerIds.has(f.id) ? [f] : [];
      const points = [f.a, ...cuts, f.b];
      return points
        .slice(1)
        .map((b, i) => ({ a: points[i]!, b }))
        .filter((piece) => facesInside(piece, f.id));
    });
    this.outer = new Set(faces.filter((f) => !innerIds.has(f.id)).map((f) => f.id));
    // The ends of a Wall between two inner faces close its band, so a room never flows into a
    // Wall through an end that meets no other line (a partition ending in a room or at a divider).
    const wallById = new Map(levelWalls.map((w) => [w.id, w]));
    const ends = this.bands.flatMap(({ wallId, ring }) => {
      if (!wallById.get(wallId)!.faceIds.every((id) => innerIds.has(id))) return [];
      const [p0, p1, q1, q0] = ring as [Vec, Vec, Vec, Vec];
      return [
        { a: p1, b: q1 },
        { a: q0, b: p0 },
      ];
    });
    this.loops = new Graph([...innerLines, ...dividers, ...ends]);
  }

  /** The Wall whose band holds `p`, if any. */
  wallAt(p: Vec): string | null {
    return this.bands.find((b) => insideRing(b.ring, p))?.wallId ?? null;
  }

  /** The loop around `p`, or null when none closes. */
  trace(p: Vec): Traced | null {
    const face = this.loops.faceAround(p);
    return face === null ? null : this.tracedFace(face);
  }

  /** A graph face as a traced loop: its region with the loose loops inside it as holes. */
  tracedFace(face: Cycle): Traced | null {
    const outline = cleanRing(face.vs, this.loops.vertices);
    if (outline === null) return null;
    const holes = this.loops
      .holesOf(face)
      .map((h) => cleanRing(h.vs, this.loops.vertices))
      .filter((ring) => ring !== null);
    return { face, region: { outline, holes } };
  }

  /** Every loop of the Level: the bounded graph faces. */
  loopFaces(): Cycle[] {
    return this.loops.cycles.filter((c) => c.area > MIN_AREA_MM2);
  }

  /** The outside walk of the connected part a loop belongs to. */
  outsideOf(face: Cycle): readonly Vec[] {
    return this.loops.outsides.get(face.component)?.ring ?? [];
  }

  loopAt(p: Vec): RoomLoop {
    const wallId = this.wallAt(p);
    if (wallId !== null) return { kind: "wall", wallId };
    const traced = this.trace(p);
    if (traced !== null) return { kind: "loop", region: traced.region };
    return { kind: "open", freeEnds: this.all.freeEndsNear(p) };
  }
}

/**
 * The traced lines of a Level depend only on the Wall faces, Walls and Room dividers, and edits
 * share the parts they leave alone: an edit that touches none of them reuses the work.
 */
const levelCache = new WeakMap<
  Plan["wallFaces"],
  Map<string, { walls: Plan["walls"]; dividers: Plan["roomDividers"]; rooms: LevelRooms }>
>();

function levelRooms(plan: Plan, levelId: string): LevelRooms {
  let levels = levelCache.get(plan.wallFaces);
  if (levels === undefined) levelCache.set(plan.wallFaces, (levels = new Map()));
  const cached = levels.get(levelId);
  if (cached !== undefined && cached.walls === plan.walls && cached.dividers === plan.roomDividers) {
    return cached.rooms;
  }
  const rooms = new LevelRooms(plan, levelId);
  levels.set(levelId, { walls: plan.walls, dividers: plan.roomDividers, rooms });
  return rooms;
}

/**
 * A point well inside a region (away from its edges), to trace its loop again from: the middle
 * of the inside stretch, on one of a few horizontal lines, that lies furthest from every edge.
 */
export function pointInside(region: Region): Vec {
  const rings = [region.outline, ...region.holes];
  const ys = region.outline.map((p) => p.y);
  const top = Math.min(...ys);
  const height = Math.max(...ys) - top;
  let best: { clearance: number; point: Vec } | null = null;
  for (let k = 1; k <= 9; k++) {
    // Off whole millimetres, so the line never runs through a corner.
    const y = top + (height * k) / 10 + 0.37;
    const xs: number[] = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = [ring[i]!, ring[j]!];
        if (a.y > y !== b.y > y) xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
      }
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const point = { x: (xs[i]! + xs[i + 1]!) / 2, y };
      let clearance = Infinity;
      for (const ring of rings) {
        for (let e = 0; e < ring.length; e++) {
          clearance = Math.min(clearance, toSegment(point, ring[e]!, ring[(e + 1) % ring.length]!).d);
        }
      }
      if (best === null || clearance > best.clearance) best = { clearance, point };
    }
  }
  return best?.point ?? region.outline[0]!;
}

const isRoom = (s: Space): s is RoomSpace => s.kind === "room";

const ringArea = (ring: readonly Vec[]) => Math.abs(signedArea(ring));
/** A region's area in mm²: its outline less its holes. */
export const regionArea = (region: Region): number =>
  ringArea(region.outline) - region.holes.reduce((sum, hole) => sum + ringArea(hole), 0);

/** The distance from `p` to the nearest edge of a region (outline or hole). */
function toBoundary(region: Region, p: Vec): number {
  let d = Infinity;
  for (const ring of [region.outline, ...region.holes]) {
    for (let i = 0; i < ring.length; i++)
      d = Math.min(d, toSegment(p, ring[i]!, ring[(i + 1) % ring.length]!).d);
  }
  return d;
}

/** Inside a region or on its edge. */
const within = (region: Region, p: Vec) =>
  regionContains(region, p) || toBoundary(region, p) <= JOIN_TOLERANCE_MM;

/** Each room of a Level traced again from a point inside its polygon, or null where no loop closes there. */
function tracePrimaries(plan: Plan, levelId: string, level: LevelRooms): Map<RoomSpace, Traced | null> {
  const traced = new Map<RoomSpace, Traced | null>();
  for (const room of plan.spaces) {
    if (room.levelId !== levelId || !isRoom(room)) continue;
    const p = pointInside(room.polygon);
    traced.set(room, level.wallAt(p) === null ? level.trace(p) : null);
  }
  return traced;
}

/** The rooms that traced to each loop. */
function roomsPerFace(primaries: ReadonlyMap<RoomSpace, Traced | null>): Map<Cycle, RoomSpace[]> {
  const perFace = new Map<Cycle, RoomSpace[]>();
  for (const [room, t] of primaries)
    if (t !== null) perFace.set(t.face, [...(perFace.get(t.face) ?? []), room]);
  return perFace;
}

/**
 * Every room of a Level traced again from a point inside its polygon: its new region, or null
 * when its loop no longer closes. Rooms that trace to one loop (the line between them is gone)
 * have no loop of their own: null for each.
 */
function traceLevel(plan: Plan, levelId: string): Map<string, Region | null> {
  const primaries = tracePrimaries(plan, levelId, levelRooms(plan, levelId));
  const perFace = roomsPerFace(primaries);
  return new Map(
    [...primaries].map(
      ([room, t]) => [room.id, t === null || perFace.get(t.face)!.length > 1 ? null : t.region] as const,
    ),
  );
}

/** A room traced again: its new region (null: not enclosed), and the parts a split cut off it. */
interface Retraced {
  region: Region | null;
  /** Smaller parts of the room's old polygon that are loops of their own now, largest first. */
  splitOff: Region[];
}

/**
 * Every room of a Level traced again, with splits: when lines drawn across a room cut its old
 * polygon into several loops, the room keeps the largest and the others are split off. A loop is
 * a part of the room when it lies within the room's old polygon (every corner inside it or on
 * its edge, a point inside it inside), is no other room's, is no Wall band, and is not a closed
 * loop drawn loose inside the room (a column: that is a hole).
 */
function retraceLevel(plan: Plan, levelId: string): Map<string, Retraced> {
  const level = levelRooms(plan, levelId);
  const primaries = tracePrimaries(plan, levelId, level);
  const perFace = roomsPerFace(primaries);
  const shared = (t: Traced | null) => t !== null && perFace.get(t.face)!.length > 1;
  const parts = new Map<RoomSpace, Traced[]>();
  for (const [room, t] of primaries) if (!shared(t)) parts.set(room, t === null ? [] : [t]);

  for (const face of level.loopFaces()) {
    if (perFace.has(face)) continue;
    const owner = [...parts.keys()].find((room) => {
      const old = room.polygon;
      const xs = old.outline.map((q) => q.x);
      const ys = old.outline.map((q) => q.y);
      const t = JOIN_TOLERANCE_MM;
      if (face.box.minX < Math.min(...xs) - t || face.box.maxX > Math.max(...xs) + t) return false;
      if (face.box.minY < Math.min(...ys) - t || face.box.maxY > Math.max(...ys) + t) return false;
      if (!face.ring.every((q) => within(old, q))) return false;
      // A loop drawn loose inside the room is a hole in it, not a part of it.
      return !level
        .outsideOf(face)
        .every((q) => regionContains(old, q) && toBoundary(old, q) > JOIN_TOLERANCE_MM);
    });
    if (owner === undefined) continue;
    const traced = level.tracedFace(face);
    if (traced === null) continue;
    const q = pointInside(traced.region);
    if (level.wallAt(q) !== null || !regionContains(owner.polygon, q)) continue;
    parts.get(owner)!.push(traced);
  }

  const result = new Map<string, Retraced>();
  for (const room of primaries.keys()) {
    const found = parts.get(room);
    if (found === undefined || found.length === 0) {
      result.set(room.id, { region: null, splitOff: [] });
      continue;
    }
    const [kept, ...rest] = found.map((t) => t.region).sort((a, b) => regionArea(b) - regionArea(a));
    result.set(room.id, { region: kept!, splitOff: rest });
  }
  return result;
}

/** `r` with the part holding `point` as the one that stays (the others split off, largest first). */
function keepingPartAt(r: Retraced, point: Vec): Retraced {
  const { region, splitOff } = r;
  if (region === null || regionContains(region, point)) return r;
  const chosen = splitOff.find((part) => regionContains(part, point));
  if (chosen === undefined) return r;
  const others = [region, ...splitOff.filter((part) => part !== chosen)];
  return { region: chosen, splitOff: others.sort((a, b) => regionArea(b) - regionArea(a)) };
}

const sameRing = (a: readonly Vec[], b: readonly Vec[]) =>
  a.length === b.length && a.every((p, i) => p.x === b[i]!.x && p.y === b[i]!.y);
const sameRegion = (a: Region, b: Region) =>
  sameRing(a.outline, b.outline) &&
  a.holes.length === b.holes.length &&
  a.holes.every((h, i) => sameRing(h, b.holes[i]!));

/**
 * The counter of the numbers in suggested room names, per Room type: "Bedroom 2" issued number 2
 * of `bedroom`. Like an ID counter it never goes down, so a number is never suggested twice.
 */
export const roomNameCounter = (roomType: string) => `room-name:${roomType}`;

/**
 * The name of a part split off a room: the room's name with the type's next number ("Kitchen" →
 * "Kitchen 2", "Bedroom 1" → "Bedroom 2"). A number the counter issued is replaced, not added to.
 * Records the number in the counters.
 */
function splitOffName(counters: Record<string, number>, room: RoomSpace): string {
  const key = roomNameCounter(room.roomType);
  const issued = Math.max(counters[key] ?? 0, 1);
  const numbered = /^(.*\S) (\d+)$/.exec(room.name);
  const stem = numbered !== null && Number(numbered[2]) <= issued ? numbered[1]! : room.name;
  counters[key] = issued + 1;
  return `${stem} ${issued + 1}`;
}

/**
 * Re-trace the rooms of the given Levels after an edit changed their Wall faces or Room dividers:
 * a room whose loop still closes takes its new polygon; one whose loop no longer closes keeps
 * its old polygon (and `derive` raises "Room not enclosed"). The Outdoor area has no polygon and
 * is never traced.
 *
 * A room cut into several loops keeps the largest part, with its ID, type and name. With `split`
 * (the Room divider edits: a divider drawn across a room splits it), every other part becomes a
 * new room of the same type, named with the type's next number; the devices follow when the edit
 * then calls `assignDeviceSpaces` (devices.ts). Without it (Wall faces drawn or moved) the other
 * parts stay empty regions, so a Rectangle room or the Room tool can make a room there. Rooms
 * whose loops became one (the line between them is gone) are not merged here: each keeps its old
 * polygon until `mergeRooms` says which one stays. Returns the Plan itself when no room changed.
 *
 * With `split`, `keep` (a point) names the part of a split room that keeps the room's ID, type
 * and name instead of the largest: the part holding the point; the largest then becomes a new
 * room like the others. A point in no part, or in a room that is not split, changes nothing.
 */
export function retraceRooms(
  plan: Plan,
  levelIds: Iterable<string>,
  { split = false, keep }: { split?: boolean; keep?: Vec } = {},
): Plan {
  const levels = new Set(levelIds);
  const retraced = new Map<string, Retraced>();
  for (const levelId of levels) {
    if (!plan.spaces.some((s) => s.levelId === levelId && isRoom(s))) continue;
    for (const [id, r] of retraceLevel(plan, levelId)) retraced.set(id, r);
  }
  let changed = false;
  const counters = { ...plan.counters };
  const added: RoomSpace[] = [];
  const spaces = plan.spaces.map((s) => {
    const found = retraced.get(s.id);
    if (!isRoom(s) || found === undefined || found.region === null) return s;
    const r = split && keep !== undefined ? keepingPartAt(found, keep) : found;
    if (r.region === null) return s;
    for (const part of split ? r.splitOff : []) {
      const id = nextId(counters, "space");
      added.push({
        id,
        levelId: s.levelId,
        kind: s.kind,
        roomType: s.roomType,
        name: splitOffName(counters, s),
        polygon: part,
      });
    }
    if ((!split || r.splitOff.length === 0) && sameRegion(s.polygon, r.region)) return s;
    changed = true;
    return { ...s, polygon: r.region };
  });
  if (!changed) return plan;
  if (added.length === 0) return { ...plan, spaces };
  return { ...plan, counters, spaces: [...spaces, ...added] };
}

/** Rooms on one Level whose loops became one: merging them waits for the user's choice. */
export interface RoomMerge {
  readonly levelId: string;
  /** Largest (by its last polygon) first: the one a merge keeps unless told otherwise. */
  readonly spaceIds: readonly string[];
}

/**
 * The rooms that now share one loop, per loop: an edit took away the line between them (a Room
 * divider or a Wall face deleted, a corner dragged until a gap opened). Each keeps its last
 * polygon and is "not enclosed" until `mergeRooms` keeps one of them. With `since`, only the
 * merges that are new since that Plan: the ones the edits after it caused.
 */
export function roomMerges(plan: Plan, since?: Plan): RoomMerge[] {
  const merges: RoomMerge[] = [];
  const levelIds = new Set(plan.spaces.filter(isRoom).map((s) => s.levelId));
  for (const levelId of [...levelIds].sort(compareIds)) {
    if (plan.spaces.filter((s) => s.levelId === levelId && isRoom(s)).length < 2) continue;
    const perFace = roomsPerFace(tracePrimaries(plan, levelId, levelRooms(plan, levelId)));
    for (const group of perFace.values()) {
      if (group.length < 2) continue;
      const spaceIds = [...group]
        .sort((a, b) => regionArea(b.polygon) - regionArea(a.polygon) || compareIds(a.id, b.id))
        .map((s) => s.id);
      merges.push({ levelId, spaceIds });
    }
  }
  if (since === undefined || merges.length === 0) return merges;
  const before = roomMerges(since);
  return merges.filter((m) => !before.some((b) => m.spaceIds.every((id) => b.spaceIds.includes(id))));
}

/** The IDs of the rooms whose loop no longer closes (or is shared with another room). */
export function roomsNotEnclosed(plan: Plan): string[] {
  const levelIds = new Set(plan.spaces.filter(isRoom).map((s) => s.levelId));
  const open = new Set<string>();
  for (const levelId of levelIds) {
    for (const [id, region] of traceLevel(plan, levelId)) if (region === null) open.add(id);
  }
  return plan.spaces.filter((s) => open.has(s.id)).map((s) => s.id);
}

/** What lies around `point` on a Level, for the Room tool: a closed loop, a Wall band, or a gap. */
export function roomLoopAt(plan: Plan, levelId: string, point: Vec): RoomLoop {
  return levelRooms(plan, levelId).loopAt(point);
}

/**
 * The outer Wall faces of a Level: those with no side, other than their Wall partner's, that
 * faces an enclosed region (the outside faces of the outer Walls, and lines on their own). Every
 * other face is inner. Wall devices on outer faces are exterior-wall devices; Eave faces are outer.
 */
export function outerWallFaceIds(plan: Plan, levelId: string): ReadonlySet<string> {
  return levelRooms(plan, levelId).outer;
}

/** The room of a Level whose polygon holds `point`, or null. */
export function roomAt(plan: Plan, levelId: string, point: Vec): string | null {
  return (
    plan.spaces.find((s) => s.levelId === levelId && isRoom(s) && regionContains(s.polygon, point))?.id ??
    null
  );
}
