import { deriveId } from "../derived-ids.ts";
import { pointInRing } from "../geometry.ts";
import { compareIds } from "../ids.ts";
import { Heap } from "./heap.ts";
import type {
  P2,
  P3,
  RoutingArea,
  RoutingInput,
  RoutingLevel,
  RoutingStretch,
  RoutingTerminal,
} from "./input.ts";

/*
 * The routing graph (spec "Routing graph"), built once per `route` call from the routing input:
 *
 * - The attic lattice: 100 mm on the top Level's cable plane, aligned to the dominant Wall face
 *   direction, 8-connected, clipped to the building. A lattice edge costs 100 (straight) or 141
 *   (diagonal) whatever the rotation. Edges touching a Keep-out area are flagged and skipped
 *   (only a cable with a Waypoint in a Keep-out area may use them, at ×1000); so are Avoid areas
 *   while Crossings are off, and, with attic outside any area set to Keep-out, that attic but for
 *   the short way from the nearest area to each Drop (`openDropAccess`).
 * - Off-lattice attic points (Drops, ceiling devices, Waypoints) join the 4 lattice points around
 *   them through escape edges. Every edge that is not a lattice edge costs its rounded straight
 *   length, `Math.round(Math.sqrt(dx² + dy² + dz²))` of its end points.
 * - Wall zones on room faces only: the upper and lower horizontal zone lines (30 cm below the
 *   ceiling / above the floor, by the room's Wall-zone mode) and vertical zones 20 cm beside room
 *   corners and Opening jambs. Every node position along a face is a column: a Device stub from
 *   the zone to a device, and a Drop from the upper zone up through the ceiling (a Drill point)
 *   to the cable plane. Edges through an Opening are left out.
 * - Partition crossings: the upper zones of two rooms joined straight through the Wall between
 *   them, with a Drill point.
 * - Two Levels: stacked-wall Drops take a vertical zone down through the floor (a ceiling Drill
 *   point of the Level below) into a room face of the Level below that lines up within 10 cm.
 *   Ceiling devices on a Level under another one are reached by Ceiling runs: straight out from
 *   their room's nearest face at the ceiling, and light to light with at most one bend, at twice
 *   their length and with no Drill point.
 * - Outdoor devices and boxes: reached from the room face behind them, through their Wall.
 * - Terminals (devices, boxes) are their own nodes, joined to the network by a zero-length edge,
 *   so a cable never passes through another cable's end.
 *
 * All numbering follows the sorted input, so the same input gives the same graph.
 */

export const KIND_ATTIC = 0;
export const KIND_DROP = 1;
export const KIND_WALL_ZONE = 2;
export const KIND_STUB = 3;
/** A zero-length join between a terminal and the network. */
export const KIND_CONNECTOR = 4;
/** The saved Route leg kind of each piece kind (`KIND_ATTIC`…). */
export const ROUTE_LEG_KINDS = ["attic", "drop", "wall-zone", "device-stub"] as const;

/** The strongest attic area an edge is in (`Graph.areaKind`). */
export const AREA_NONE = 0;
export const AREA_TRUNK = 1;
export const AREA_AVOID = 2;
export const AREA_KEEP_OUT = 3;

export const LATTICE_MM = 100;
const DIAGONAL_COST = 141;
/** Upper and lower horizontal zone centre lines, from the ceiling / floor. */
export const HORIZONTAL_ZONE_MM = 300;
/** Vertical zone centre line, beside corners and Opening jambs. */
export const VERTICAL_ZONE_MM = 200;
/** Area percent for Keep-out edges, for a cable allowed through them. */
export const KEEP_OUT_PERCENT = 100_000;
/** A Ceiling run costs this many times its length. */
const CEILING_RUN_FACTOR = 2;
/** Room faces of two Levels this close (plan mm) line up, so a Drop continues from one to the other. */
export const STACK_MM = 100;
/** Two room faces this close to parallel (cosine) and the same way round face the same side. */
const STACK_PARALLEL = 0.999;
/** A Waypoint this close to a room face (plan mm) lies on it; it is on the 100 mm lattice, the face need not be. */
const WAYPOINT_ON_FACE_MM = 75;
/** A Waypoint this close to a height (mm) is at it. */
const WAYPOINT_HEIGHT_MM = 50;

export interface Drill {
  id: string;
  kind: "ceiling" | "wall";
  /** The Level (ceiling) or the Wall (wall) drilled through. */
  surfaceId: string;
  at: P3;
}

/** Where a Waypoint is in the graph. */
export interface WaypointPlace {
  /** The Waypoint's id. */
  id: string;
  node: number;
  /**
   * The nodes the route passes for it, in route order: `[node]`, or for a ceiling Waypoint that
   * moves a cable end's Drop, the ceiling point and the cable-plane point above it (end `from`:
   * up; end `to`: down), so that end runs along the wall zone and rises through the new hole.
   */
  stops: number[];
  /** In a Keep-out area: its cable may cross Keep-out edges. */
  inKeepOut: boolean;
}

export interface Graph {
  nodeCount: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  edgeCount: number;
  /** Ends of edge e: ea[e] → eb[e]. Half-edge 2e runs a→b, 2e+1 b→a. */
  ea: Int32Array;
  eb: Int32Array;
  kind: Uint8Array;
  /** Cost length (mm-equivalents) times area percent times Headroom percent (10 000 = ×1). */
  lenAH: Float64Array;
  /** Rounded real length in mm. */
  realLen: Float64Array;
  keepOut: Uint8Array;
  /** Index into `drills`, or -1. */
  drill: Int32Array;
  /** Index into `areaIds` of the strongest attic area the edge touches, or -1; `areaKind` 0 none, 1 trunk, 2 avoid, 3 keep-out. */
  area: Int32Array;
  areaKind: Uint8Array;
  areaIds: string[];
  drills: Drill[];
  /** Half-edges leaving each node: offsets[n] .. offsets[n+1] into `out`. */
  offsets: Int32Array;
  out: Int32Array;
  /** Unit direction of each half-edge (0,0,0 for a zero-length one). */
  dir: Float64Array;
  /** The lattice frame: (ux, uy) is the lattice's first axis in the plan. */
  ux: number;
  uy: number;
  /** The smallest `lenAH` per mm any edge has (10 000 = ×1), for an admissible heuristic. */
  minAH: number;
  terminalNode: Map<string, number>;
  /** The attic node straight above a terminal (its Drop point), when it has one. */
  dropNode: Map<string, number>;
  /** Per cable id, its Waypoints in search-leg order; null when one is not on the graph. */
  waypoints: Map<string, WaypointPlace[] | null>;
}

const AREA_RANK = { trunk: AREA_TRUNK, avoid: AREA_AVOID, "keep-out": AREA_KEEP_OUT } as const;

/** How the router uses one kind of attic: its area percent, and whether it keeps out of it. */
interface AtticUse {
  percent: number;
  keepOut: boolean;
}

const cross = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
function segmentsMeet(a: P2, b: P2, c: P2, d: P2): boolean {
  const d1 = Math.sign(cross(a, b, c));
  const d2 = Math.sign(cross(a, b, d));
  const d3 = Math.sign(cross(c, d, a));
  const d4 = Math.sign(cross(c, d, b));
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  const on = (p: P2, q: P2, r: P2) =>
    cross(p, q, r) === 0 &&
    Math.min(p.x, q.x) <= r.x &&
    r.x <= Math.max(p.x, q.x) &&
    Math.min(p.y, q.y) <= r.y &&
    r.y <= Math.max(p.y, q.y);
  return on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);
}

function distanceToSegment(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  const ex = p.x - (a.x + t * dx);
  const ey = p.y - (a.y + t * dy);
  return Math.sqrt(ex * ex + ey * ey);
}

function touches(p: P2, q: P2, poly: P2[]): boolean {
  if (pointInRing(p, poly) || pointInRing(q, poly)) return true;
  for (let k = 0; k < poly.length; k++)
    if (segmentsMeet(p, q, poly[k]!, poly[(k + 1) % poly.length]!)) return true;
  return false;
}

/** Whether part of the segment p–q lies strictly inside the polygon (more than 0.5 mm from its border). */
function entersInside(p: P2, q: P2, poly: P2[]): boolean {
  const strictlyIn = (r: P2) => {
    if (!pointInRing(r, poly)) return false;
    for (let k = 0; k < poly.length; k++)
      if (distanceToSegment(r, poly[k]!, poly[(k + 1) % poly.length]!) <= 0.5) return false;
    return true;
  };
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    if (strictlyIn({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })) return true;
  }
  for (let k = 0; k < poly.length; k++) {
    const c = poly[k]!;
    const d = poly[(k + 1) % poly.length]!;
    if (
      Math.sign(cross(p, q, c)) * Math.sign(cross(p, q, d)) < 0 &&
      Math.sign(cross(c, d, p)) * Math.sign(cross(c, d, q)) < 0
    )
      return true;
  }
  return false;
}

const roundedLength = (dx: number, dy: number, dz: number) =>
  Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz));

/** The dominant Wall face direction of a Level, mod 90°, as a unit vector in [0°, 90°). */
function dominantDirection(level: RoutingLevel | undefined): { ux: number; uy: number } {
  const groups: { ux: number; uy: number; total: number }[] = [];
  for (const f of level?.faces ?? []) {
    let dx = f.b.x - f.a.x;
    let dy = f.b.y - f.a.y;
    const l = Math.sqrt(dx * dx + dy * dy);
    if (l === 0) continue;
    for (let i = 0; i < 4 && !(dx > 0 && dy >= 0); i++) [dx, dy] = [dy, -dx];
    const ux = dx / l;
    const uy = dy / l;
    const g = groups.find((g) => Math.abs(g.ux * uy - g.uy * ux) < 0.01);
    if (g === undefined) groups.push({ ux, uy, total: l });
    else g.total += l;
  }
  let best = { ux: 1, uy: 0, total: -1 };
  for (const g of groups) if (g.total > best.total) best = g;
  // An axis-aligned plan keeps exact integer lattice points.
  return Math.abs(best.uy) < 1e-9 ? { ux: 1, uy: 0 } : { ux: best.ux, uy: best.uy };
}

class Builder {
  x: number[] = [];
  y: number[] = [];
  z: number[] = [];
  ea: number[] = [];
  eb: number[] = [];
  kind: number[] = [];
  lenAH: number[] = [];
  factor: number[] = [];
  realLen: number[] = [];
  keepOut: number[] = [];
  drill: number[] = [];
  area: number[] = [];
  areaKind: number[] = [];
  drills: Drill[] = [];
  drillIndex = new Map<string, number>();
  edgeKeys = new Set<string>();
  /** Wall-zone and off-lattice nodes by integer position. */
  nodeAt = new Map<string, number>();

  node(x: number, y: number, z: number): number {
    this.x.push(x);
    this.y.push(y);
    this.z.push(z);
    return this.x.length - 1;
  }

  /** The network node at an integer position, made on first use. */
  nodeKeyed(p: P3): number {
    const key = `${p.x},${p.y},${p.z}`;
    let n = this.nodeAt.get(key);
    if (n === undefined) {
      n = this.node(p.x, p.y, p.z);
      this.nodeAt.set(key, n);
    }
    return n;
  }

  drillOf(d: Drill): number {
    let i = this.drillIndex.get(d.id);
    if (i === undefined) {
      i = this.drills.length;
      this.drills.push(d);
      this.drillIndex.set(d.id, i);
    }
    return i;
  }

  edge(
    a: number,
    b: number,
    kind: number,
    costLen: number,
    opts: {
      areaPercent?: number;
      headPercent?: number;
      keepOut?: boolean;
      drill?: number;
      area?: number;
      areaKind?: number;
      /** Known to be new (lattice edges), so the duplicate check is skipped. */
      unique?: boolean;
    } = {},
  ) {
    if (a === b) return;
    if (opts.unique !== true) {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (this.edgeKeys.has(key)) return;
      this.edgeKeys.add(key);
    }
    this.ea.push(a);
    this.eb.push(b);
    this.kind.push(kind);
    const factor = (opts.areaPercent ?? 100) * (opts.headPercent ?? 100);
    this.factor.push(factor);
    this.lenAH.push(costLen * factor);
    this.realLen.push(
      roundedLength(this.x[b]! - this.x[a]!, this.y[b]! - this.y[a]!, this.z[b]! - this.z[a]!),
    );
    this.keepOut.push(opts.keepOut ? 1 : 0);
    this.drill.push(opts.drill ?? -1);
    this.area.push(opts.area ?? -1);
    this.areaKind.push(opts.areaKind ?? 0);
  }

  /** Edge e's cost length: `lenAH` is cost length × factor, both whole numbers, so it is exact. */
  costLength(e: number): number {
    return this.lenAH[e]! / this.factor[e]!;
  }

  /**
   * Price edge e at area percent `to` instead of `from` (its factor is area % × Headroom %), with
   * its cost length and Headroom percent kept.
   */
  reprice(e: number, from: number, to: number) {
    const costLen = this.costLength(e);
    this.factor[e] = (this.factor[e]! / from) * to;
    this.lenAH[e] = costLen * this.factor[e]!;
  }

  /** A zero-length edge between two nodes at the same point. */
  connector(a: number, b: number) {
    if (a === b) return;
    this.ea.push(a);
    this.eb.push(b);
    this.kind.push(KIND_CONNECTOR);
    this.lenAH.push(0);
    this.factor.push(10_000);
    this.realLen.push(0);
    this.keepOut.push(0);
    this.drill.push(-1);
    this.area.push(-1);
    this.areaKind.push(0);
  }
}

interface StretchGeometry {
  stretch: RoutingStretch;
  level: RoutingLevel;
  length: number;
  tx: number;
  ty: number;
  upperZ: number;
  lowerZ: number;
  upper: boolean;
  lower: boolean;
  /** s (integer mm along) → the column there. */
  columns: Map<number, Column>;
  /** Where the lower zone runs on a face without one, to reach devices under Openings (s from, s to). */
  lowerRanges: [number, number][];
}

/**
 * A column of a room face: the extra heights wanted in it, whether it is a vertical zone, and
 * whether a stacked-wall Drop leaves it downwards (`down`) or lands in it from the Level above
 * (`landing`), and how far down a Drop to an outdoor box behind it goes (`dropTo`).
 */
interface Column {
  zone: boolean;
  zs: Set<number>;
  down?: boolean;
  landing?: boolean;
  /** A device here is under an Opening and reached from the lower zone. */
  lowered?: boolean;
  dropTo?: number;
}

/** The Builder arrays the attic lattice fills (it comes first, so a cached copy goes back as it was). */
const LATTICE_ARRAYS = [
  "x",
  "y",
  "z",
  "ea",
  "eb",
  "kind",
  "lenAH",
  "factor",
  "realLen",
  "keepOut",
  "drill",
  "area",
  "areaKind",
] as const;

/** A built attic lattice, kept for the next build whose lattice is made from the same input. */
interface LatticeEntry {
  key: string;
  planeZ: number;
  latticeAt: (i: number, j: number) => number;
  arrays: Record<(typeof LATTICE_ARRAYS)[number], number[]>;
}

/**
 * What a graph build can reuse from earlier builds (the routing Worker keeps one). Reusing it never
 * changes the graph: the attic lattice is built first, from the attic, its weights and the top
 * Level only, so a copy is exactly what building it again gives.
 */
export interface GraphCache {
  lattice: LatticeEntry | null;
}

export function buildGraph(input: RoutingInput, cache?: GraphCache): Graph {
  const b = new Builder();
  const levels = new Map(input.levels.map((l) => [l.id, l]));
  const attic = input.attic;
  const topLevel = attic === null ? undefined : levels.get(attic.levelId);
  const { ux, uy } = dominantDirection(topLevel);
  const areas = [...(attic?.areas ?? [])].sort(
    (p, q) => AREA_RANK[q.kind] - AREA_RANK[p.kind] || compareIds(p.id, q.id),
  );
  const areaIds = areas.map((a) => a.id);
  const areaBoxes = areas.map((a) => ({
    x0: Math.min(...a.polygon.map((p) => p.x)),
    x1: Math.max(...a.polygon.map((p) => p.x)),
    y0: Math.min(...a.polygon.map((p) => p.y)),
    y1: Math.max(...a.polygon.map((p) => p.y)),
  }));
  const w = input.weights.attic;
  /**
   * How each kind of attic is priced, and whether the router keeps out of it (only a cable with a
   * Waypoint in it passes, at ×1000): Keep-out areas, Avoid areas while Crossings are off, and the
   * attic outside any area set to Keep-out (but for the short way to each Drop, `openDropAccess`).
   */
  const keptOut: AtticUse = { percent: KEEP_OUT_PERCENT, keepOut: true };
  const used = (percent: number): AtticUse => ({ percent, keepOut: false });
  const atticUse: Record<RoutingArea["kind"] | "outside", AtticUse> = {
    trunk: used(w.trunkAreaPercent),
    avoid: w.allowCrossings ? used(w.avoidAreaPercent) : keptOut,
    "keep-out": keptOut,
    outside: { neutral: used(100), avoid: used(w.avoidAreaPercent), "keep-out": keptOut }[w.outsideAreas],
  };

  /**
   * The strongest area an attic segment is in (areas are sorted strongest first). A Trunk area
   * counts when the segment touches it; an Avoid or Keep-out area only when the segment enters its
   * inside, so a cable may run along the border of a walkway or a hatch, or end on it.
   */
  const areaOf = (p: P2, q: P2): number => {
    for (let i = 0; i < areas.length; i++) {
      const bb = areaBoxes[i]!;
      if (Math.max(p.x, q.x) < bb.x0 || Math.min(p.x, q.x) > bb.x1) continue;
      if (Math.max(p.y, q.y) < bb.y0 || Math.min(p.y, q.y) > bb.y1) continue;
      const poly = areas[i]!.polygon;
      if (areas[i]!.kind === "trunk" ? touches(p, q, poly) : entersInside(p, q, poly)) return i;
    }
    return -1;
  };
  const headroom = attic?.headroom ?? null;
  const headPercentAt = (p: P2): number => {
    if (headroom === null) return 100;
    if (headroom.kind === "flat") {
      return headroom.band === "none"
        ? w.headroomBelow500Percent
        : headroom.band === "crawl"
          ? w.headroomBelow1200Percent
          : 100;
    }
    let d = Infinity;
    for (const e of headroom.eaves) d = Math.min(d, distanceToSegment(p, e.a, e.b));
    if (d < headroom.noAccessWithinMm) return w.headroomBelow500Percent;
    if (d < headroom.crawlWithinMm) return w.headroomBelow1200Percent;
    return 100;
  };
  const atticEdge = (a: number, c: number, costLen: number, unique = false) => {
    const p = { x: b.x[a]!, y: b.y[a]! };
    const q = { x: b.x[c]!, y: b.y[c]! };
    const i = areaOf(p, q);
    const kind = i < 0 ? AREA_NONE : AREA_RANK[areas[i]!.kind];
    const use = atticUse[i < 0 ? "outside" : areas[i]!.kind];
    b.edge(a, c, KIND_ATTIC, costLen, {
      areaPercent: use.percent,
      headPercent: headPercentAt({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }),
      keepOut: use.keepOut,
      area: i,
      areaKind: kind,
      unique,
    });
  };

  // --- The attic lattice.
  let latticeAt: (i: number, j: number) => number = () => -1;
  let i0 = 0;
  let j0 = 0;
  let planeZ = 0;
  const latticeKey =
    cache === undefined || attic === null ? null : JSON.stringify([attic, w, topLevel ?? null]);
  const cached = latticeKey !== null && cache!.lattice?.key === latticeKey ? cache!.lattice : null;
  if (cached !== null) {
    planeZ = cached.planeZ;
    latticeAt = cached.latticeAt;
    for (const name of LATTICE_ARRAYS) b[name] = cached.arrays[name].slice();
  } else if (attic !== null && attic.footprint.length > 0) {
    planeZ = attic.planeMm;
    const frameA = (p: P2) => p.x * ux + p.y * uy;
    const frameB = (p: P2) => -p.x * uy + p.y * ux;
    const all = attic.footprint.flat();
    i0 = Math.floor(Math.min(...all.map(frameA)) / LATTICE_MM);
    const i1 = Math.ceil(Math.max(...all.map(frameA)) / LATTICE_MM);
    j0 = Math.floor(Math.min(...all.map(frameB)) / LATTICE_MM);
    const j1 = Math.ceil(Math.max(...all.map(frameB)) / LATTICE_MM);
    const ni = i1 - i0 + 1;
    const nj = j1 - j0 + 1;
    const grid = new Int32Array(ni * nj).fill(-1);
    const rings = attic.footprint;
    const ringBoxes = rings.map((r) => ({
      x0: Math.min(...r.map((p) => p.x)) - 1,
      x1: Math.max(...r.map((p) => p.x)) + 1,
      y0: Math.min(...r.map((p) => p.y)) - 1,
      y1: Math.max(...r.map((p) => p.y)) + 1,
    }));
    const inside = (p: P2) =>
      rings.some((ring, r) => {
        const bb = ringBoxes[r]!;
        if (p.x < bb.x0 || p.x > bb.x1 || p.y < bb.y0 || p.y > bb.y1) return false;
        if (pointInRing(p, ring)) return true;
        for (let k = 0; k < ring.length; k++) {
          if (distanceToSegment(p, ring[k]!, ring[(k + 1) % ring.length]!) <= 1) return true;
        }
        return false;
      });
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const A = i * LATTICE_MM;
        const B = j * LATTICE_MM;
        const p = { x: A * ux - B * uy, y: A * uy + B * ux };
        if (inside(p)) grid[(j - j0) * ni + (i - i0)] = b.node(p.x, p.y, planeZ);
      }
    }
    latticeAt = (i, j) => (i < i0 || i > i1 || j < j0 || j > j1 ? -1 : grid[(j - j0) * ni + (i - i0)]!);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const n = latticeAt(i, j);
        if (n < 0) continue;
        const east = latticeAt(i + 1, j);
        const northEast = latticeAt(i + 1, j + 1);
        const north = latticeAt(i, j + 1);
        const northWest = latticeAt(i - 1, j + 1);
        if (east >= 0) atticEdge(n, east, LATTICE_MM, true);
        if (northEast >= 0) atticEdge(n, northEast, DIAGONAL_COST, true);
        if (north >= 0) atticEdge(n, north, LATTICE_MM, true);
        if (northWest >= 0) atticEdge(n, northWest, DIAGONAL_COST, true);
      }
    }
  }
  if (latticeKey !== null && cached === null) {
    const arrays = Object.fromEntries(LATTICE_ARRAYS.map((name) => [name, b[name].slice()]));
    cache!.lattice = { key: latticeKey, planeZ, latticeAt, arrays: arrays as LatticeEntry["arrays"] };
  }

  /** The attic node at a plan point on the cable plane, joined to the lattice by escape edges. */
  const atticNode = (p: P2): number => {
    const A = p.x * ux + p.y * uy;
    const B = -p.x * uy + p.y * ux;
    const ia = A / LATTICE_MM;
    const jb = B / LATTICE_MM;
    // A point within 1 mm of a lattice point is that point (a Waypoint is saved in whole mm, a
    // rotated lattice's points are not).
    const near = latticeAt(Math.round(ia), Math.round(jb));
    if (near >= 0 && Math.abs(b.x[near]! - p.x) <= 1 && Math.abs(b.y[near]! - p.y) <= 1) return near;
    const key = `${p.x},${p.y},${planeZ}`;
    const known = b.nodeAt.get(key);
    if (known !== undefined) return known;
    const n = b.nodeKeyed({ x: p.x, y: p.y, z: planeZ });
    const fi = Math.floor(ia);
    const fj = Math.floor(jb);
    for (let reach = 0; reach <= 2; reach++) {
      let joined = false;
      for (let j = fj - reach; j <= fj + 1 + reach; j++) {
        for (let i = fi - reach; i <= fi + 1 + reach; i++) {
          const m = latticeAt(i, j);
          if (m < 0) continue;
          atticEdge(n, m, roundedLength(b.x[m]! - p.x, b.y[m]! - p.y, 0));
          joined = true;
        }
      }
      if (joined) break;
    }
    return n;
  };

  // --- Wall zones: first every column each room face needs.
  const stretches = [...input.stretches].sort((p, q) => compareIds(p.id, q.id));
  const geo = new Map<string, StretchGeometry>();
  for (const stretch of stretches) {
    const level = levels.get(stretch.levelId);
    if (level === undefined) continue;
    const dx = stretch.b.x - stretch.a.x;
    const dy = stretch.b.y - stretch.a.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 1) continue;
    const g: StretchGeometry = {
      stretch,
      level,
      length,
      tx: dx / length,
      ty: dy / length,
      upperZ: level.ceilingMm - HORIZONTAL_ZONE_MM,
      lowerZ: level.floorMm + HORIZONTAL_ZONE_MM,
      upper: stretch.wallZoneMode === "vertical+upper",
      lower: stretch.wallZoneMode === "vertical+lower",
      columns: new Map(),
      lowerRanges: [],
    };
    const L = Math.round(length);
    const column = (s: number) => {
      const at = Math.max(0, Math.min(L, Math.round(s)));
      let c = g.columns.get(at);
      if (c === undefined) {
        c = { zone: false, zs: new Set() } satisfies Column;
        g.columns.set(at, c);
      }
      return c;
    };
    column(0);
    column(L);
    const zoneAt = (s: number) => {
      if (s >= 0 && s <= L) column(s).zone = true;
    };
    if (stretch.cornerA) zoneAt(VERTICAL_ZONE_MM);
    if (stretch.cornerB) zoneAt(L - VERTICAL_ZONE_MM);
    for (const o of stretch.openings) {
      zoneAt(o.fromMm - VERTICAL_ZONE_MM);
      zoneAt(o.toMm + VERTICAL_ZONE_MM);
    }
    geo.set(stretch.id, g);
  }
  const columnOf = (g: StretchGeometry, s: number) => {
    const L = Math.round(g.length);
    const at = Math.max(0, Math.min(L, Math.round(s)));
    let c = g.columns.get(at);
    if (c === undefined) {
      c = { zone: false, zs: new Set() };
      g.columns.set(at, c);
    }
    return { at, c };
  };
  /** How far along a room face a plan point falls, and how far off its line. */
  const project = (g: StretchGeometry, p: P2) => {
    const rx = p.x - g.stretch.a.x;
    const ry = p.y - g.stretch.a.y;
    return { along: rx * g.tx + ry * g.ty, off: Math.abs(-rx * g.ty + ry * g.tx) };
  };
  const pointOf = (g: StretchGeometry, s: number): P2 => ({
    x: Math.round(g.stretch.a.x + g.tx * s) + 0,
    y: Math.round(g.stretch.a.y + g.ty * s) + 0,
  });

  // Stacked-wall Drops: each vertical zone of a room face taken down through the floor into the
  // same side of the Wall below, where a room face of the Level below lines up within 10 cm.
  const ordered = [...input.levels].sort((p, q) => p.floorMm - q.floorMm || compareIds(p.id, q.id));
  const below = new Map(ordered.slice(1).map((l, i) => [l.id, ordered[i]!]));
  const stacks: { gU: StretchGeometry; s: number; gL: StretchGeometry; sL: number }[] = [];
  for (const gU of geo.values()) {
    const lower = below.get(gU.level.id);
    if (lower === undefined) continue;
    const zones = [...gU.columns].filter(([, c]) => c.zone).map(([s]) => s);
    for (const s of zones.sort((p, q) => p - q)) {
      const p = pointOf(gU, s);
      let best: { gL: StretchGeometry; along: number; off: number } | null = null;
      for (const gL of geo.values()) {
        if (gL.level.id !== lower.id || gL.tx * gU.tx + gL.ty * gU.ty < STACK_PARALLEL) continue;
        const { along, off } = project(gL, p);
        if (off > STACK_MM || along < 0 || along > gL.length) continue;
        if (best === null || off < best.off) best = { gL, along, off };
      }
      if (best === null) continue;
      const landing = columnOf(best.gL, best.along);
      landing.c.landing = true;
      gU.columns.get(s)!.down = true;
      stacks.push({ gU, s, gL: best.gL, sL: landing.at });
    }
  }

  // Terminals on room faces.
  const terminals = [...input.terminals].sort((p, q) => compareIds(p.id, q.id));
  for (const t of terminals) {
    if (t.mount !== "wall" || t.stretchId === undefined) continue;
    const g = geo.get(t.stretchId);
    if (g === undefined) continue;
    const { at: s, c } = columnOf(g, t.alongMm ?? 0);
    c.zs.add(t.at.z);
    // A device under an Opening, whose stub up to the upper zone would cross it: the lower zone is
    // used on that face for it, from the vertical zone beside the nearer jamb to below the device.
    const opening = g.lower || t.at.z >= g.upperZ ? undefined : blockingOpening(g, s, s, t.at.z, g.upperZ);
    if (opening !== undefined) {
      const zones = [...g.columns].filter(([, col]) => col.zone).map(([at]) => at);
      const before = zones.filter((at) => at <= opening.fromMm);
      const after = zones.filter((at) => at >= opening.toMm);
      const left = before.length === 0 ? undefined : Math.max(...before);
      const right = after.length === 0 ? undefined : Math.min(...after);
      const jamb =
        left !== undefined && (right === undefined || s - opening.fromMm <= opening.toMm - s) ? left : right;
      if (jamb !== undefined) {
        c.lowered = true;
        g.lowerRanges.push([Math.min(jamb, s), Math.max(jamb, s)]);
      }
    }
    // An outdoor box is reached by a Drop on the inside face above it.
    if (t.kind === "box" && t.through !== undefined) c.dropTo = Math.min(c.dropTo ?? Infinity, t.at.z);
  }

  // Ceiling runs: a ceiling device on a Level under another one is reached straight out at a right
  // angle from its room's nearest face (the first by id on a tie), from that face's upper zone.
  const ceilingFoot = new Map<string, { g: StretchGeometry; s: number; roomId: string }>();
  for (const t of terminals) {
    if (t.mount !== "ceiling" || t.roomId === undefined || levels.get(t.levelId)?.top !== false) continue;
    let best: { g: StretchGeometry; along: number; off: number } | null = null;
    for (const g of geo.values()) {
      if (g.stretch.roomId !== t.roomId) continue;
      const { along, off } = project(g, t.at);
      if (along < 0 || along > g.length) continue;
      // A face whose foot is under an Opening reaching the ceiling cannot start a Ceiling run.
      if (g.stretch.openings.some((o) => along > o.fromMm && along < o.toMm && o.topMm >= g.level.ceilingMm))
        continue;
      if (best === null || off < best.off) best = { g, along, off };
    }
    if (best !== null)
      ceilingFoot.set(t.id, { g: best.g, s: columnOf(best.g, best.along).at, roomId: t.roomId });
  }

  // Waypoints: on the cable plane, or on a room face at a zone or ceiling height.
  const cables = [...input.cables].sort((p, q) => compareIds(p.id, q.id));
  type Placed = { id: string } & (
    | { attic: P2; inKeepOut: boolean }
    | { g: StretchGeometry; s: number; z: number; end: "from" | "to" | undefined }
  );
  const placedWaypoints = new Map<string, Placed[] | null>();
  for (const cable of cables) {
    if (cable.waypoints.length === 0) continue;
    const ordered = [
      ...cable.waypoints.filter((wp) => wp.end === "from"),
      ...cable.waypoints.filter((wp) => wp.end === undefined),
      ...cable.waypoints.filter((wp) => wp.end === "to"),
    ];
    const places: Placed[] = [];
    let ok = true;
    for (const wp of ordered) {
      if (attic !== null && Math.abs(wp.at.z - attic.planeMm) <= WAYPOINT_HEIGHT_MM) {
        const inKeepOut = areas.some((a) => atticUse[a.kind].keepOut && pointInRing(wp.at, a.polygon));
        places.push({ id: wp.id, attic: { x: wp.at.x, y: wp.at.y }, inKeepOut });
        continue;
      }
      let best: { g: StretchGeometry; s: number; off: number; z: number } | null = null;
      for (const g of geo.values()) {
        if (wp.at.z < g.level.floorMm || wp.at.z > g.level.ceilingMm + WAYPOINT_HEIGHT_MM) continue;
        const rx = wp.at.x - g.stretch.a.x;
        const ry = wp.at.y - g.stretch.a.y;
        const along = rx * g.tx + ry * g.ty;
        const off = Math.abs(-rx * g.ty + ry * g.tx);
        if (
          off > WAYPOINT_ON_FACE_MM ||
          along < -WAYPOINT_ON_FACE_MM ||
          along > g.length + WAYPOINT_ON_FACE_MM
        )
          continue;
        const z = Math.abs(wp.at.z - g.level.ceilingMm) <= WAYPOINT_HEIGHT_MM ? g.level.ceilingMm : wp.at.z;
        if (best === null || off < best.off) best = { g, s: along, off, z };
      }
      if (best === null) {
        ok = false;
        break;
      }
      const { at, c } = columnOf(best.g, best.s);
      if (best.z !== best.g.level.ceilingMm) c.zs.add(best.z);
      places.push({ id: wp.id, g: best.g, s: at, z: best.z, end: wp.end });
    }
    placedWaypoints.set(cable.id, ok ? places : null);
  }

  // Partition crossings: each room face's columns taken straight through its Wall to the room face behind.
  const crossings: {
    g1: StretchGeometry;
    s1: number;
    g2: StretchGeometry;
    s2: number;
    wallId: string;
    thickness: number;
  }[] = [];
  const byFace = new Map<string, StretchGeometry[]>();
  for (const g of geo.values()) {
    const list = byFace.get(g.stretch.faceId) ?? [];
    list.push(g);
    byFace.set(g.stretch.faceId, list);
  }
  for (const g1 of geo.values()) {
    if (!g1.upper) continue;
    for (const s1 of [...g1.columns.keys()].sort((p, q) => p - q)) {
      const wall = g1.stretch.walls.find(
        (wl) => wl.partnerFaceId !== null && wl.fromMm <= s1 && s1 <= wl.toMm,
      );
      if (wall === undefined) continue;
      const p = pointOf(g1, s1);
      for (const g2 of byFace.get(wall.partnerFaceId!) ?? []) {
        if (g2 === g1 || !g2.upper || g2.level.id !== g1.level.id) continue;
        const rx = p.x - g2.stretch.a.x;
        const ry = p.y - g2.stretch.a.y;
        const along = rx * g2.tx + ry * g2.ty;
        if (along < 0 || along > g2.length) continue;
        const { at } = columnOf(g2, along);
        crossings.push({ g1, s1, g2, s2: at, wallId: wall.id, thickness: wall.thicknessMm });
      }
    }
  }

  // --- Wall-zone nodes and edges.
  const wallNode = (g: StretchGeometry, s: number, z: number) => b.nodeKeyed({ ...pointOf(g, s), z });
  /** Per ceiling node of a column, the cable-plane node its Drop rises to. */
  const dropTop = new Map<number, number>();
  for (const g of geo.values()) {
    const ss = [...g.columns.keys()].sort((p, q) => p - q);
    const level = g.level;
    for (const s of ss) {
      const col = g.columns.get(s)!;
      const zs = new Set<number>([g.upperZ, level.ceilingMm, ...col.zs]);
      if (g.lower || col.zone || col.lowered === true) zs.add(g.lowerZ);
      if (col.down === true) zs.add(level.floorMm);
      const sorted = [...zs].sort((p, q) => p - q);
      const termZs = [...col.zs].filter((z) => z < g.upperZ);
      const bottom = col.zone
        ? sorted[0]!
        : termZs.length === 0
          ? g.upperZ
          : Math.min(...termZs, g.lower || col.lowered === true ? g.lowerZ : Infinity);
      for (let k = 0; k + 1 < sorted.length; k++) {
        const z0 = sorted[k]!;
        const z1 = sorted[k + 1]!;
        if (z0 < bottom) continue;
        if (openingBlocks(g, s, s, z0, z1)) continue;
        const kind = columnKind(g, col, z0);
        b.edge(wallNode(g, s, z0), wallNode(g, s, z1), kind, z1 - z0);
      }
      if (level.top && attic !== null && !openingBlocks(g, s, s, level.ceilingMm, level.ceilingMm)) {
        const p = pointOf(g, s);
        const c = wallNode(g, s, level.ceilingMm);
        const a = atticNode(p);
        const drill = b.drillOf({
          id: deriveId("drill", "ceiling", level.id, p.x, p.y),
          kind: "ceiling",
          surfaceId: level.id,
          at: { ...p, z: level.ceilingMm },
        });
        b.edge(c, a, KIND_DROP, attic.planeMm - level.ceilingMm, { drill });
        dropTop.set(c, a);
      }
    }
    const line = (z: number, within?: [number, number][]) => {
      for (let k = 0; k + 1 < ss.length; k++) {
        if (within !== undefined && !within.some(([lo, hi]) => lo <= ss[k]! && ss[k + 1]! <= hi)) continue;
        if (openingBlocks(g, ss[k]!, ss[k + 1]!, z, z)) continue;
        b.edge(wallNode(g, ss[k]!, z), wallNode(g, ss[k + 1]!, z), KIND_WALL_ZONE, ss[k + 1]! - ss[k]!);
      }
    };
    if (g.upper) line(g.upperZ);
    if (g.lower) line(g.lowerZ);
    else if (g.lowerRanges.length > 0) line(g.lowerZ, g.lowerRanges);
  }
  for (const { gU, s, gL, sL } of stacks) {
    const floor = gU.level.floorMm;
    const ceilingBelow = gL.level.ceilingMm;
    if (openingBlocks(gU, s, s, floor, floor) || openingBlocks(gL, sL, sL, ceilingBelow, ceilingBelow))
      continue;
    const top = wallNode(gU, s, floor);
    const bottom = wallNode(gL, sL, ceilingBelow);
    const p = pointOf(gL, sL);
    // The floor of the Level above is the ceiling of the one below: a ceiling Drill point of that Level.
    const drill = b.drillOf({
      id: deriveId("drill", "ceiling", gL.level.id, p.x, p.y),
      kind: "ceiling",
      surfaceId: gL.level.id,
      at: { ...p, z: ceilingBelow },
    });
    b.edge(top, bottom, KIND_DROP, roundedLength(b.x[top]! - p.x, b.y[top]! - p.y, floor - ceilingBelow), {
      drill,
    });
  }
  for (const c of crossings) {
    if (openingBlocks(c.g1, c.s1, c.s1, c.g1.upperZ, c.g1.upperZ)) continue;
    if (openingBlocks(c.g2, c.s2, c.s2, c.g2.upperZ, c.g2.upperZ)) continue;
    const n1 = wallNode(c.g1, c.s1, c.g1.upperZ);
    const n2 = wallNode(c.g2, c.s2, c.g2.upperZ);
    const mid = {
      x: Math.round((b.x[n1]! + b.x[n2]!) / 2) + 0,
      y: Math.round((b.y[n1]! + b.y[n2]!) / 2) + 0,
      z: c.g1.upperZ,
    };
    const drill = b.drillOf({
      id: deriveId("drill", c.wallId, mid.x, mid.y, mid.z),
      kind: "wall",
      surfaceId: c.wallId,
      at: mid,
    });
    b.edge(n1, n2, KIND_WALL_ZONE, roundedLength(b.x[n2]! - b.x[n1]!, b.y[n2]! - b.y[n1]!, 0), { drill });
  }

  // --- Terminals.
  const terminalNode = new Map<string, number>();
  const dropNode = new Map<string, number>();
  /** Per room, the ceiling devices reached by Ceiling runs (in terminal id order), with their nearest face. */
  const ceilingDevices = new Map<string, { node: number; g: StretchGeometry }[]>();
  /** A straight Ceiling run between two nodes at a ceiling: a wall-zone edge at twice its length. */
  const ceilingRun = (p: number, q: number) =>
    b.edge(p, q, KIND_WALL_ZONE, CEILING_RUN_FACTOR * roundedLength(b.x[q]! - b.x[p]!, b.y[q]! - b.y[p]!, 0));
  for (const t of terminals) {
    const level = levels.get(t.levelId);
    if (level === undefined) continue;
    const n = b.node(t.at.x, t.at.y, t.at.z);
    terminalNode.set(t.id, n);
    attachTerminal(t, n, level);
  }
  // Light to light in one room, with at most one bend: straight when they line up with the first
  // light's nearest face (or square to it), else both ways round its corner.
  for (const lights of ceilingDevices.values()) {
    for (let i = 0; i < lights.length; i++) {
      for (let j = i + 1; j < lights.length; j++) {
        const { node: p, g } = lights[i]!;
        const q = lights[j]!.node;
        const dx = b.x[q]! - b.x[p]!;
        const dy = b.y[q]! - b.y[p]!;
        const du = dx * g.tx + dy * g.ty;
        const dv = -dx * g.ty + dy * g.tx;
        if (Math.abs(du) <= 1 || Math.abs(dv) <= 1) {
          ceilingRun(p, q);
          continue;
        }
        const z = b.z[p]!;
        for (const corner of [
          { x: b.x[p]! + du * g.tx, y: b.y[p]! + du * g.ty },
          { x: b.x[p]! - dv * g.ty, y: b.y[p]! + dv * g.tx },
        ]) {
          const c = b.nodeKeyed({ x: Math.round(corner.x) + 0, y: Math.round(corner.y) + 0, z });
          ceilingRun(p, c);
          ceilingRun(c, q);
        }
      }
    }
  }

  function attachTerminal(t: RoutingTerminal, n: number, level: RoutingLevel) {
    const hasAttic = level.top && attic !== null;
    if (t.mount === "wall" && t.stretchId !== undefined && geo.has(t.stretchId)) {
      const g = geo.get(t.stretchId)!;
      const s = columnOf(g, t.alongMm ?? 0).at;
      const p = pointOf(g, s);
      const onFace = b.nodeKeyed({ ...p, z: t.at.z });
      if (t.through !== undefined) {
        // Like a partition hole, the hole is named and placed by the middle of the Wall.
        const out = t.through.outside;
        const mid = {
          x: Math.round((p.x + out.x) / 2) + 0,
          y: Math.round((p.y + out.y) / 2) + 0,
          z: t.at.z,
        };
        const drill = b.drillOf({
          id: deriveId("drill", t.through.wallId, mid.x, mid.y, mid.z),
          kind: "wall",
          surfaceId: t.through.wallId,
          at: mid,
        });
        b.edge(n, onFace, KIND_STUB, roundedLength(p.x - t.at.x, p.y - t.at.y, 0), { drill });
      } else if (p.x === t.at.x && p.y === t.at.y) {
        b.connector(n, onFace);
      } else {
        b.edge(n, onFace, KIND_STUB, roundedLength(p.x - t.at.x, p.y - t.at.y, 0));
      }
      if (hasAttic) dropNode.set(t.id, atticNode(p));
      return;
    }
    const foot = ceilingFoot.get(t.id);
    if (foot !== undefined) {
      const c = b.nodeKeyed({ x: t.at.x, y: t.at.y, z: level.ceilingMm });
      b.connector(n, c);
      ceilingRun(wallNode(foot.g, foot.s, level.ceilingMm), c);
      const list = ceilingDevices.get(foot.roomId) ?? [];
      list.push({ node: c, g: foot.g });
      ceilingDevices.set(foot.roomId, list);
      return;
    }
    // Anything else on a Level under another one is on no room face and has no attic above it.
    if (!hasAttic) return;
    const p = { x: t.at.x, y: t.at.y };
    const a = atticNode(p);
    dropNode.set(t.id, a);
    if (t.mount === "ceiling" || t.at.z <= level.ceilingMm) {
      const c = t.at.z === level.ceilingMm ? n : b.nodeKeyed({ ...p, z: level.ceilingMm });
      if (c !== n) b.edge(n, c, KIND_DROP, level.ceilingMm - t.at.z);
      const drill = b.drillOf({
        id: deriveId("drill", "ceiling", level.id, p.x, p.y),
        kind: "ceiling",
        surfaceId: level.id,
        at: { ...p, z: level.ceilingMm },
      });
      b.edge(c, a, KIND_DROP, attic!.planeMm - level.ceilingMm, { drill });
    } else {
      // A box in the attic: routed from where it is.
      b.edge(n, a, KIND_DROP, Math.abs(t.at.z - attic!.planeMm));
    }
  }

  // Attic outside any area set to Keep-out: the short way to each Drop opens. Before the Waypoint
  // nodes, so a Waypoint never opens a way of its own.
  const outsideKeptOut = atticUse.outside.keepOut;
  if (outsideKeptOut && attic !== null) openDropAccess(b, planeZ, w.avoidAreaPercent);

  // --- Waypoint nodes.
  const waypoints = new Map<string, WaypointPlace[] | null>();
  const atticPlaces: WaypointPlace[] = [];
  for (const [cableId, places] of placedWaypoints) {
    waypoints.set(
      cableId,
      places === null
        ? null
        : places.map((p) => {
            if ("attic" in p) {
              const node = atticNode(p.attic);
              const place = { id: p.id, node, stops: [node], inKeepOut: p.inKeepOut };
              atticPlaces.push(place);
              return place;
            }
            const node = wallNode(p.g, p.s, p.z);
            // A moved Drop: the cable end reaches the hole along the wall zone and goes up through it.
            const top = p.end === undefined ? undefined : dropTop.get(node);
            const stops = top === undefined ? [node] : p.end === "from" ? [node, top] : [top, node];
            return { id: p.id, node, stops, inKeepOut: false };
          }),
    );
  }
  if (outsideKeptOut && atticPlaces.length > 0) {
    // A Waypoint outside any area, off every Drop's short way, is in kept-out attic too.
    const usable = new Uint8Array(b.x.length);
    for (let e = 0; e < b.ea.length; e++) {
      if (b.kind[e] === KIND_ATTIC && b.keepOut[e] === 0) usable[b.ea[e]!] = usable[b.eb[e]!] = 1;
    }
    for (const place of atticPlaces) if (usable[place.node] === 0) place.inKeepOut = true;
  }

  return finish(b, { ux, uy, areaIds, terminalNode, dropNode, waypoints });
}

/**
 * The kind of a column edge starting at height z0. Above the upper zone a column is a Drop from
 * the attic, from the Level above, or down to an outdoor box behind it; on a Level under another
 * one it is otherwise the start of a Ceiling run. A stacked-wall Drop runs down its whole
 * vertical zone, and the column above an outdoor box is a Drop down to it.
 */
function columnKind(g: StretchGeometry, col: Column, z0: number): number {
  const toBox = col.dropTo !== undefined;
  if (z0 >= g.upperZ) return g.level.top || col.landing === true || toBox ? KIND_DROP : KIND_WALL_ZONE;
  if (col.down === true || (toBox && z0 >= col.dropTo!)) return KIND_DROP;
  return col.zone ? KIND_WALL_ZONE : KIND_STUB;
}

/** The first Opening of a room face that a piece of zone between (s0, z0) and (s1, z1) passes through. */
function blockingOpening(g: StretchGeometry, s0: number, s1: number, z0: number, z1: number) {
  return g.stretch.openings.find((o) => {
    const alongOverlap =
      s0 === s1 ? s0 > o.fromMm && s0 < o.toMm : Math.min(s1, o.toMm) > Math.max(s0, o.fromMm);
    const heightOverlap =
      z0 === z1 ? z0 >= o.bottomMm && z0 <= o.topMm : Math.min(z1, o.topMm) > Math.max(z0, o.bottomMm);
    return alongOverlap && heightOverlap;
  });
}
const openingBlocks = (g: StretchGeometry, s0: number, s1: number, z0: number, z1: number) =>
  blockingOpening(g, s0, s1, z0, z1) !== undefined;

/**
 * The half-edges leaving each node, over the edges `use` keeps (all when left out): node n's are
 * `out[offsets[n]]` up to `out[offsets[n + 1] - 1]`, half-edge 2e running a→b and 2e+1 b→a, in edge
 * order.
 */
function halfEdges(
  nodeCount: number,
  ea: ArrayLike<number>,
  eb: ArrayLike<number>,
  use: (e: number) => boolean = () => true,
): { offsets: Int32Array; out: Int32Array } {
  const edgeCount = ea.length;
  const offsets = new Int32Array(nodeCount + 1);
  for (let e = 0; e < edgeCount; e++) {
    if (!use(e)) continue;
    offsets[ea[e]! + 1]!++;
    offsets[eb[e]! + 1]!++;
  }
  for (let n = 0; n < nodeCount; n++) offsets[n + 1]! += offsets[n]!;
  const fill = offsets.slice(0, nodeCount);
  const out = new Int32Array(offsets[nodeCount]!);
  for (let e = 0; e < edgeCount; e++) {
    if (!use(e)) continue;
    out[fill[ea[e]!]!++] = 2 * e;
    out[fill[eb[e]!]!++] = 2 * e + 1;
  }
  return { offsets, out };
}

/**
 * Attic outside any area set to Keep-out (#314): open the short way from the nearest Trunk or Avoid
 * area to each Drop, or every Drop outside the drawn areas would be unreachable. Each edge outside
 * any area on a shortest way (by cost length: area and Headroom left out) from the top of a Drop to
 * the nearest node of an area edge the router may use is opened, priced like a Crossing (its
 * Headroom kept); every other edge outside any area stays kept out. All the shortest ways are
 * opened, not one, so the search can still take the one with the fewest bends. One Dijkstra from
 * every area node at once, then one walk down from the Drops: the edges opened depend on the graph
 * alone, never on the order anything is visited in.
 */
function openDropAccess(b: Builder, planeZ: number, avoidPercent: number) {
  const nodeCount = b.x.length;
  const edgeCount = b.ea.length;
  const { offsets, out } = halfEdges(
    nodeCount,
    b.ea,
    b.eb,
    (e) => b.kind[e] === KIND_ATTIC && b.areaKind[e] === AREA_NONE,
  );
  const head = (h: number) => headOf(b, h);

  const dist = new Float64Array(nodeCount).fill(Infinity);
  const heap = new Heap();
  const seed = (n: number) => {
    if (dist[n] === 0) return;
    dist[n] = 0;
    heap.push(0, 0, n);
  };
  for (let e = 0; e < edgeCount; e++) {
    if (b.kind[e] !== KIND_ATTIC || b.areaKind[e] === AREA_NONE || b.keepOut[e] === 1) continue;
    seed(b.ea[e]!);
    seed(b.eb[e]!);
  }
  while (heap.size > 0) {
    const d = heap.f[0]!;
    const n = heap.s[0]!;
    heap.pop();
    if (d > dist[n]!) continue;
    for (let k = offsets[n]!; k < offsets[n + 1]!; k++) {
      const h = out[k]!;
      const m = head(h);
      const nd = d + b.costLength(h >> 1);
      if (nd < dist[m]!) {
        dist[m] = nd;
        heap.push(nd, 0, m);
      }
    }
  }

  const seen = new Uint8Array(nodeCount);
  const stack: number[] = [];
  const visit = (n: number) => {
    if (seen[n] === 1 || dist[n] === 0 || dist[n] === Infinity) return;
    seen[n] = 1;
    stack.push(n);
  };
  for (let e = 0; e < edgeCount; e++) {
    if (b.kind[e] !== KIND_DROP) continue;
    if (b.z[b.ea[e]!] === planeZ) visit(b.ea[e]!);
    if (b.z[b.eb[e]!] === planeZ) visit(b.eb[e]!);
  }
  while (stack.length > 0) {
    const n = stack.pop()!;
    for (let k = offsets[n]!; k < offsets[n + 1]!; k++) {
      const h = out[k]!;
      const e = h >> 1;
      const m = head(h);
      if (dist[m]! + b.costLength(e) !== dist[n]) continue;
      if (b.keepOut[e] === 1) {
        b.reprice(e, KEEP_OUT_PERCENT, avoidPercent);
        b.keepOut[e] = 0;
      }
      visit(m);
    }
  }
}

function finish(
  b: Builder,
  rest: Pick<Graph, "ux" | "uy" | "areaIds" | "terminalNode" | "dropNode" | "waypoints">,
): Graph {
  const nodeCount = b.x.length;
  const edgeCount = b.ea.length;
  const ea = Int32Array.from(b.ea);
  const eb = Int32Array.from(b.eb);
  const { offsets, out } = halfEdges(nodeCount, ea, eb);
  const x = Float64Array.from(b.x);
  const y = Float64Array.from(b.y);
  const z = Float64Array.from(b.z);
  const dir = new Float64Array(6 * edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const dx = x[eb[e]!]! - x[ea[e]!]!;
    const dy = y[eb[e]!]! - y[ea[e]!]!;
    const dz = z[eb[e]!]! - z[ea[e]!]!;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l > 0) dir.set([dx / l, dy / l, dz / l, -dx / l, -dy / l, -dz / l], 6 * e);
  }
  // The cheapest area × Headroom factor any usable edge has (10 000 = ×1).
  let minAH = 10_000;
  for (let e = 0; e < edgeCount; e++) if (b.keepOut[e] === 0) minAH = Math.min(minAH, b.factor[e]!);
  return {
    nodeCount,
    x,
    y,
    z,
    edgeCount,
    ea,
    eb,
    kind: Uint8Array.from(b.kind),
    lenAH: Float64Array.from(b.lenAH),
    realLen: Float64Array.from(b.realLen),
    keepOut: Uint8Array.from(b.keepOut),
    drill: Int32Array.from(b.drill),
    area: Int32Array.from(b.area),
    areaKind: Uint8Array.from(b.areaKind),
    drills: b.drills,
    offsets,
    out,
    dir,
    minAH,
    ...rest,
  };
}

/** The node a half-edge runs to (half-edge 2e runs a→b, 2e+1 b→a). */
export const headOf = (
  graph: { readonly ea: ArrayLike<number>; readonly eb: ArrayLike<number> },
  h: number,
): number => (h & 1 ? graph.ea[h >> 1]! : graph.eb[h >> 1]!);
/** The node a half-edge runs from. */
export const tailOf = (graph: Graph, h: number): number => (h & 1 ? graph.eb[h >> 1]! : graph.ea[h >> 1]!);
/** A node's position in whole mm (`+ 0` turns a rounded -0 into 0). */
export const pointOf = (graph: Graph, n: number): P3 => ({
  x: Math.round(graph.x[n]!) + 0,
  y: Math.round(graph.y[n]!) + 0,
  z: Math.round(graph.z[n]!) + 0,
});
