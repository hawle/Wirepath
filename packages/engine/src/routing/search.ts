import { headOf, KIND_ATTIC, tailOf, type Graph } from "./graph.ts";

/*
 * Integer-cost A* on (point, direction) states: a state is the half-edge a node was reached by, so
 * bend costs are exact. Costs are whole numbers in millionths of a mm-equivalent: an edge is its
 * cost length × area % × Headroom % (× 10 000 for ×1), plus its Drill point cost, all times the
 * sharing % (100, or the stage's shared-edge % when the edge already carries a cable or is on the
 * Trunk proposal); a bend adds its weight × 1 000 000. Every value stays an exact integer in a
 * double. The heap breaks ties on (f, h, state index), and neighbours come in graph order, so the
 * result never depends on anything but the input.
 */

export const UNIT = 1_000_000;

/** What one cable's search costs. */
export interface Stage {
  sharedPercent: number;
  drillPoint: number;
  bend45: number;
  bend90: number;
  /** A Waypoint in a Keep-out area lets the cable cross Keep-out edges (at ×1000). */
  allowKeepOut: boolean;
}

/** Live usage: how many routed cables use each edge, and the Trunk proposal. */
export interface Usage {
  count: Int32Array;
  proposal: Uint8Array;
}

export interface Bounds {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

class Heap {
  f = new Float64Array(1024);
  h = new Float64Array(1024);
  s = new Int32Array(1024);
  size = 0;
  private less(i: number, j: number) {
    const f = this.f;
    if (f[i] !== f[j]) return f[i]! < f[j]!;
    const h = this.h;
    if (h[i] !== h[j]) return h[i]! < h[j]!;
    return this.s[i]! < this.s[j]!;
  }
  private swap(i: number, j: number) {
    const f = this.f[i]!;
    this.f[i] = this.f[j]!;
    this.f[j] = f;
    const h = this.h[i]!;
    this.h[i] = this.h[j]!;
    this.h[j] = h;
    const s = this.s[i]!;
    this.s[i] = this.s[j]!;
    this.s[j] = s;
  }
  push(f: number, h: number, s: number) {
    if (this.size === this.f.length) {
      const grow = <T extends Float64Array | Int32Array>(a: T, make: (n: number) => T) => {
        const b = make(a.length * 2);
        b.set(a);
        return b;
      };
      this.f = grow(this.f, (n) => new Float64Array(n));
      this.h = grow(this.h, (n) => new Float64Array(n));
      this.s = grow(this.s, (n) => new Int32Array(n));
    }
    let i = this.size++;
    this.f[i] = f;
    this.h[i] = h;
    this.s[i] = s;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  /** Removes the smallest entry; read its state from `s[0]` first. */
  pop() {
    this.size--;
    if (this.size === 0) return;
    this.f[0] = this.f[this.size]!;
    this.h[0] = this.h[this.size]!;
    this.s[0] = this.s[this.size]!;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < this.size && this.less(l, m)) m = l;
      if (r < this.size && this.less(r, m)) m = r;
      if (m === i) break;
      this.swap(i, m);
      i = m;
    }
  }
}

/** Reusable per-graph search arrays, reset by a generation stamp. */
export class Searcher {
  private g: Float64Array;
  private parent: Int32Array;
  private stamp: Int32Array;
  private closed: Int32Array;
  private gen = 0;
  private lowerCache = new Map<string, Float64Array>();
  private heap = new Heap();
  /** States expanded by all searches so far (for benchmarks). */
  expanded = 0;
  /** Connected components without and with Keep-out edges, to give up at once on an unreachable goal. */
  private parts: Int32Array;
  private partsWithKeepOut: Int32Array;
  constructor(private graph: Graph) {
    this.parts = components(graph, false);
    this.partsWithKeepOut = components(graph, true);
    const states = 2 * graph.edgeCount;
    this.g = new Float64Array(states);
    this.parent = new Int32Array(states);
    this.stamp = new Int32Array(states);
    this.closed = new Int32Array(states);
  }

  /** The cost of a half-edge's edge for a cable, given live usage. */
  edgeCost(e: number, stage: Stage, usage: Usage): number {
    const G = this.graph;
    const drill = G.drill[e]! >= 0 ? stage.drillPoint * 10_000 : 0;
    const share = usage.count[e]! > 0 || usage.proposal[e] === 1 ? stage.sharedPercent : 100;
    return (G.lenAH[e]! + drill) * share;
  }

  /** The bend cost from arriving by half-edge `hin` to leaving by `hout`. */
  bendCost(hin: number, hout: number, stage: Stage): number {
    if (hin < 0) return 0;
    const d = this.graph.dir;
    const i = 3 * hin;
    const o = 3 * hout;
    const ax = d[i]!;
    const ay = d[i + 1]!;
    const az = d[i + 2]!;
    const bx = d[o]!;
    const by = d[o + 1]!;
    const bz = d[o + 2]!;
    if ((ax === 0 && ay === 0 && az === 0) || (bx === 0 && by === 0 && bz === 0)) return 0;
    const c = ax * bx + ay * by + az * bz;
    if (c > 0.92) return 0;
    if (c > 0.38) return stage.bend45 * UNIT;
    if (c > -0.38) return stage.bend90 * UNIT;
    return (stage.bend90 + stage.bend45) * UNIT;
  }

  /**
   * The heuristic for a goal: the exact cheapest cost from every node to it with no bends, every
   * edge at its lowest possible price (shared, so at the shared-edge percent), and the usage left
   * out. It never overestimates and is consistent, and it does not depend on usage, so it is
   * worked out once per goal, stage and bounds and reused by every pass. Infinity where the goal
   * cannot be reached within the bounds.
   */
  lowerBounds(goal: number, stage: Stage, bounds: Bounds | null): Float64Array {
    const key = `${goal}:${stage.sharedPercent}:${stage.drillPoint}:${stage.allowKeepOut}:${
      bounds === null ? "all" : `${bounds.x0},${bounds.x1},${bounds.y0},${bounds.y1}`
    }`;
    const cached = this.lowerCache.get(key);
    if (cached !== undefined) return cached;
    const G = this.graph;
    const { x, y, offsets, out, ea, eb, keepOut, lenAH, drill: drills } = G;
    const allowKeepOut = stage.allowKeepOut;
    const dist = new Float64Array(G.nodeCount).fill(Infinity);
    const share = Math.min(100, stage.sharedPercent);
    const drill = stage.drillPoint * 10_000;
    const heap = new Heap();
    dist[goal] = 0;
    heap.push(0, 0, goal);
    while (heap.size > 0) {
      const d = heap.f[0]!;
      const n = heap.s[0]!;
      heap.pop();
      if (d > dist[n]!) continue;
      for (let k = offsets[n]!; k < offsets[n + 1]!; k++) {
        const h = out[k]!;
        const e = h >> 1;
        if (keepOut[e] === 1 && !allowKeepOut) continue;
        const m = h & 1 ? ea[e]! : eb[e]!;
        if (
          bounds !== null &&
          (x[m]! < bounds.x0 || x[m]! > bounds.x1 || y[m]! < bounds.y0 || y[m]! > bounds.y1)
        )
          continue;
        const nd = d + (lenAH[e]! + (drills[e]! >= 0 ? drill : 0)) * share;
        if (nd < dist[m]!) {
          dist[m] = nd;
          heap.push(nd, 0, m);
        }
      }
    }
    this.lowerCache.set(key, dist);
    return dist;
  }

  /**
   * The cheapest path from `start` to `goal` as half-edges, or null. `bounds` limits the plan area
   * searched; the heuristic is `lowerBounds`.
   */
  path(start: number, goal: number, stage: Stage, usage: Usage, bounds: Bounds | null): number[] | null {
    if (start === goal) return [];
    const parts = stage.allowKeepOut ? this.partsWithKeepOut : this.parts;
    if (parts[start] !== parts[goal]) return null;
    const G = this.graph;
    const gen = ++this.gen;
    const heap = this.heap;
    heap.size = 0;
    const lower = this.lowerBounds(goal, stage, bounds);
    // The hot loop reads plain typed arrays only (edgeCost and bendCost, inlined).
    const { x, y, ea, eb, offsets, out, keepOut, lenAH, drill, dir } = G;
    const { count, proposal } = usage;
    const gArr = this.g;
    const parent = this.parent;
    const stamp = this.stamp;
    const closed = this.closed;
    const allowKeepOut = stage.allowKeepOut;
    const shared = stage.sharedPercent;
    const drillCost = stage.drillPoint * 10_000;
    const b45 = stage.bend45 * UNIT;
    const b90 = stage.bend90 * UNIT;
    const b135 = b45 + b90;
    const bx0 = bounds === null ? -Infinity : bounds.x0;
    const bx1 = bounds === null ? Infinity : bounds.x1;
    const by0 = bounds === null ? -Infinity : bounds.y0;
    const by1 = bounds === null ? Infinity : bounds.y1;
    const relax = (from: number, h: number, base: number) => {
      const e = h >> 1;
      if (keepOut[e] === 1 && !allowKeepOut) return;
      const n = h & 1 ? ea[e]! : eb[e]!;
      const hh = lower[n]!;
      if (hh === Infinity) return;
      const nx = x[n]!;
      const ny = y[n]!;
      if (nx < bx0 || nx > bx1 || ny < by0 || ny > by1) return;
      let cost =
        base +
        (lenAH[e]! + (drill[e]! >= 0 ? drillCost : 0)) * (count[e]! > 0 || proposal[e] === 1 ? shared : 100);
      if (from >= 0) {
        const i = 3 * from;
        const o = 3 * h;
        const ax = dir[i]!;
        const ay = dir[i + 1]!;
        const az = dir[i + 2]!;
        const qx = dir[o]!;
        const qy = dir[o + 1]!;
        const qz = dir[o + 2]!;
        if (!((ax === 0 && ay === 0 && az === 0) || (qx === 0 && qy === 0 && qz === 0))) {
          const c = ax * qx + ay * qy + az * qz;
          if (c <= 0.92) cost += c > 0.38 ? b45 : c > -0.38 ? b90 : b135;
        }
      }
      if (stamp[h] === gen && gArr[h]! <= cost) return;
      stamp[h] = gen;
      gArr[h] = cost;
      parent[h] = from;
      heap.push(cost + hh, hh, h);
    };
    for (let k = offsets[start]!; k < offsets[start + 1]!; k++) relax(-1, out[k]!, 0);
    while (heap.size > 0) {
      const h = heap.s[0]!;
      heap.pop();
      if (closed[h] === gen) continue;
      closed[h] = gen;
      this.expanded++;
      const n = h & 1 ? ea[h >> 1]! : eb[h >> 1]!;
      if (n === goal) {
        const path: number[] = [];
        for (let c = h; c >= 0; c = parent[c]!) path.push(c);
        return path.reverse();
      }
      const base = gArr[h]!;
      const twin = h ^ 1;
      for (let k = offsets[n]!; k < offsets[n + 1]!; k++) {
        const o = out[k]!;
        if (o !== twin) relax(h, o, base);
      }
    }
    return null;
  }
}

/** A component label per node (the smallest node index in it), over edges usable by the search. */
function components(graph: Graph, withKeepOut: boolean): Int32Array {
  const parent = Int32Array.from({ length: graph.nodeCount }, (_, i) => i);
  const find = (n: number): number => {
    while (parent[n] !== n) {
      parent[n] = parent[parent[n]!]!;
      n = parent[n]!;
    }
    return n;
  };
  for (let e = 0; e < graph.edgeCount; e++) {
    if (!withKeepOut && graph.keepOut[e] === 1) continue;
    const a = find(graph.ea[e]!);
    const b = find(graph.eb[e]!);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  }
  for (let n = 0; n < graph.nodeCount; n++) parent[n] = find(n);
  return parent;
}

/**
 * The Trunk proposal: a Steiner tree over the attic from the first terminal to all the others,
 * grown by repeatedly joining the nearest unjoined terminal to the tree (Takahashi–Matsuyama). Edge
 * costs are length × area × Headroom only. Returns the tree's edges.
 */
export function trunkProposal(graph: Graph, terminals: number[]): Uint8Array {
  const tree = new Uint8Array(graph.edgeCount);
  if (terminals.length < 2) return tree;
  const inTree = new Uint8Array(graph.nodeCount);
  const remaining = new Set(terminals.slice(1));
  const dist = new Float64Array(graph.nodeCount).fill(Infinity);
  const via = new Int32Array(graph.nodeCount).fill(-1);
  const { offsets, out, ea, eb, kind, keepOut, lenAH } = graph;
  const heap = new Heap();
  const join = (n: number) => {
    inTree[n] = 1;
    dist[n] = 0;
    heap.push(0, 0, n);
  };
  join(terminals[0]!);
  // One Dijkstra from the growing tree: each joined path's nodes go back in at distance 0, and
  // distances only fall, so the search carries on instead of starting again for every terminal.
  while (heap.size > 0 && remaining.size > 0) {
    const d = heap.f[0]!;
    const n = heap.s[0]!;
    heap.pop();
    if (d > dist[n]!) continue;
    if (inTree[n] === 0 && remaining.has(n)) {
      remaining.delete(n);
      for (let m = n; inTree[m] === 0;) {
        const h = via[m]!;
        join(m);
        tree[h >> 1] = 1;
        m = tailOf(graph, h);
      }
      continue;
    }
    for (let k = offsets[n]!; k < offsets[n + 1]!; k++) {
      const h = out[k]!;
      const e = h >> 1;
      if (kind[e] !== KIND_ATTIC || keepOut[e] === 1) continue;
      const m = h & 1 ? ea[e]! : eb[e]!;
      const nd = d + lenAH[e]!;
      if (nd < dist[m]!) {
        dist[m] = nd;
        via[m] = h;
        heap.push(nd, 0, m);
      }
    }
  }
  return tree;
}
