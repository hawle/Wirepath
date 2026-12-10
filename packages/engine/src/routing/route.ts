import { deriveId, routeId, routeLegId } from "../derived-ids.ts";
import type { Warning } from "../derived.ts";
import { compareIds } from "../ids.ts";
import type { CableKind, Plan } from "../schema.ts";
import {
  buildGraph,
  type GraphCache,
  KIND_ATTIC,
  KIND_CONNECTOR,
  AREA_AVOID,
  AREA_TRUNK,
  headOf,
  pointOf,
  tailOf,
  SEGMENT_KINDS,
  type Graph,
} from "./graph.ts";
import type { P3, RoutingCable, RoutingInput } from "./input.ts";
import { Searcher, trunkProposal, type Bounds, type Stage, type Usage } from "./search.ts";

/*
 * The router (spec "Routing model", PRD #172 "Engine: router"): a pure function of the routing
 * input. Cables are routed farthest first (attic-stage cables, then room-stage ones), each against
 * the others' usage, then improved by up to 3 rip-up-and-reroute passes; the pass with the lowest
 * total cost is kept.
 */

type Route = Plan["routes"][number];
type RouteLeg = Plan["routeLegs"][number];

/** A hole a route drills, merged where several cables pass it. */
export interface DrillPoint {
  /** From where it is and what it passes: `drill:ceiling:<level>:<x>:<y>` or `drill:<wall>:<x>:<y>:<z>`. */
  id: string;
  kind: "ceiling" | "wall";
  /** The Level whose ceiling, or the Wall, it passes. */
  surfaceId: string;
  position: P3;
  cableIds: string[];
}

/** Where routes pass an Avoid area: the attic edges inside it, merged across cables. */
export interface Crossing {
  id: string;
  areaId: string;
  cableIds: string[];
  lengthMm: number;
  /** The straight pieces of route inside the area. */
  pieces: [P3, P3][];
}

export interface RoutingSummary {
  totalLengthMm: number;
  atticLengthMm: number;
  /** Attic cable inside Trunk areas. */
  trunkLengthMm: number;
  drillPointCount: number;
  noRouteCount: number;
  lengthByCircuitMm: Record<string, number>;
  /** Each routed cable's length along its path (a cable with no route has none). */
  lengthByCableMm: Record<string, number>;
}

export interface RoutingResult {
  /** In cable id order, Plan shapes; a cable with no path has none. */
  routes: Route[];
  routeLegs: RouteLeg[];
  drillPoints: DrillPoint[];
  crossings: Crossing[];
  /** "Box in the attic", "No route found". */
  warnings: Warning[];
  summary: RoutingSummary;
  /** The total weighted cost (integer, millionths of a mm-equivalent), to compare two results. */
  cost: number;
  /** States the searches expanded (benchmarks only). */
  expanded: number;
}

/** The previous result, as the Plan stores it. */
export interface PreviousRoutes {
  routes: readonly Route[];
  routeLegs: readonly RouteLeg[];
}

const ATTIC_STAGE: ReadonlySet<CableKind> = new Set(["feeder", "hub-link", "direct"]);
/** How far past its ends' box a search looks first (plan mm). */
const SEARCH_MARGIN_MM = 2000;
const RIP_UP_PASSES = 3;

/** A previous Route kept as it is, with its path walked back onto the graph. */
interface Kept {
  routed: Routed;
  route: Route;
  routeLegs: RouteLeg[];
}

interface Routed {
  /** Half-edges in order, connectors included. */
  halves: number[];
  /** The plan area its searches looked at (all its search legs'), or null when a search leg searched the whole graph. */
  box: Bounds | null;
}

/**
 * What `route` may reuse between runs (the routing Worker keeps one): the attic lattice, and the
 * whole graph with its search tables (the heuristic per goal) while nothing that shapes the graph
 * changed. It never changes a result: the same input gives the same output with or without it.
 */
export interface RoutingCache {
  readonly graph: GraphCache;
  whole: { key: string; graph: Graph; searcher: Searcher } | null;
}

export function createRoutingCache(): RoutingCache {
  return { graph: { lattice: null }, whole: null };
}

/** What the graph is built from: the input, with each cable only by its id and Waypoints. */
const graphKey = (input: RoutingInput) =>
  JSON.stringify({ ...input, cables: input.cables.map((c) => [c.id, c.waypoints]) });

/**
 * Route the cables of a routing input.
 *
 * - With no `previous`, every cable is routed (a full route).
 * - With `previous`, its Routes are kept as they are, and only cables with no previous Route,
 *   plus those in `affected`, are routed against the kept cables' usage, with one rip-up pass
 *   among them (incremental; #188 picks `affected`). A kept Route that no longer fits the graph
 *   is routed again. When no routed cable's path differs from its previous Route, the rip-up
 *   pass is skipped.
 * - `cache` only saves work (see `RoutingCache`).
 */
export function route(
  input: RoutingInput,
  previous?: PreviousRoutes,
  affected?: Iterable<string>,
  cache?: RoutingCache,
): RoutingResult {
  const key = cache === undefined ? "" : graphKey(input);
  const reuse = cache?.whole?.key === key ? cache.whole : null;
  const graph = reuse?.graph ?? buildGraph(input, cache?.graph);
  const searcher = reuse?.searcher ?? new Searcher(graph);
  if (cache !== undefined && reuse === null) cache.whole = { key, graph, searcher };
  const expandedBefore = searcher.expanded;
  const cables = [...input.cables].sort((a, b) => compareIds(a.id, b.id));
  const terminals = new Map(input.terminals.map((t) => [t.id, t]));
  const board = [...input.terminals].sort((a, b) => compareIds(a.id, b.id)).find((t) => t.board);

  const stageOf = (cable: RoutingCable): Stage => {
    const w = ATTIC_STAGE.has(cable.kind) ? input.weights.attic : input.weights.room;
    const places = graph.waypoints.get(cable.id);
    return {
      sharedPercent: w.sharedEdgePercent,
      drillPoint: w.drillPoint,
      bend45: w.bend45,
      bend90: w.bend90,
      allowKeepOut: places?.some((p) => p.inKeepOut) ?? false,
    };
  };

  // The Trunk proposal: board → every box and direct device that an attic-stage cable reaches.
  const proposalEnds = new Set<string>();
  for (const c of cables) {
    if (!ATTIC_STAGE.has(c.kind)) continue;
    for (const end of [c.from, c.to]) if (end !== board?.id) proposalEnds.add(end);
  }
  const proposalFrom = (root: number) => {
    const nodes = [root];
    for (const id of [...proposalEnds].sort(compareIds)) {
      const n = graph.dropNode.get(id);
      if (n !== undefined && !nodes.includes(n)) nodes.push(n);
    }
    return trunkProposal(graph, nodes);
  };
  const boardDrop = board === undefined ? undefined : graph.dropNode.get(board.id);
  const usage: Usage = {
    count: new Int32Array(graph.edgeCount),
    proposal: boardDrop === undefined ? new Uint8Array(graph.edgeCount) : proposalFrom(boardDrop),
  };
  /*
   * A board on a Level under another one has no Drop of its own: the proposal starts where its
   * first routed cable (a kept one, else the farthest Feeder or direct cable) rises out onto the
   * attic cable plane, and that first cable is routed again against it.
   */
  let needsRoot = board !== undefined && boardDrop === undefined;
  const riserTop = (c: RoutingCable, r: Routed | null): number | undefined => {
    if (r === null || board === undefined || (c.from !== board.id && c.to !== board.id)) return undefined;
    const halves = c.from === board.id ? r.halves : [...r.halves].reverse().map((h) => h ^ 1);
    const h = halves.find((x) => graph.kind[x >> 1] === KIND_ATTIC);
    return h === undefined ? undefined : tailOf(graph, h);
  };
  const rootAt = (c: RoutingCable, r: Routed | null) => {
    const root = needsRoot ? riserTop(c, r) : undefined;
    if (root === undefined) return false;
    usage.proposal = proposalFrom(root);
    needsRoot = false;
    return true;
  };

  // Farthest first: attic-stage cables, then room-stage ones; integer straight-line mm from the board.
  const distance = (id: string) => {
    const t = terminals.get(id);
    if (t === undefined || board === undefined) return 0;
    const dx = t.at.x - board.at.x;
    const dy = t.at.y - board.at.y;
    const dz = t.at.z - board.at.z;
    return Math.floor(Math.sqrt(dx * dx + dy * dy + dz * dz));
  };
  const reach = new Map(cables.map((c) => [c.id, Math.max(distance(c.from), distance(c.to))]));
  const order = [...cables].sort(
    (a, b) =>
      Number(!ATTIC_STAGE.has(a.kind)) - Number(!ATTIC_STAGE.has(b.kind)) ||
      reach.get(b.id)! - reach.get(a.id)! ||
      compareIds(a.id, b.id),
  );

  const routeCable = (cable: RoutingCable): Routed | null => {
    const from = graph.terminalNode.get(cable.from);
    const to = graph.terminalNode.get(cable.to);
    const places = graph.waypoints.get(cable.id);
    if (from === undefined || to === undefined || places === null) return null;
    const stops = [from, ...(places ?? []).flatMap((p) => p.stops), to];
    const stage = stageOf(cable);
    const halves: number[] = [];
    let box: Bounds | null = null;
    let whole = false;
    for (let i = 0; i + 1 < stops.length; i++) {
      const a = stops[i]!;
      const b = stops[i + 1]!;
      const bounds = boundsOf(graph, a, b);
      let searchLeg = searcher.path(a, b, stage, usage, bounds);
      if (searchLeg === null) {
        whole = true;
        searchLeg = searcher.path(a, b, stage, usage, null);
      }
      if (searchLeg === null) return null;
      halves.push(...searchLeg);
      box =
        box === null
          ? bounds
          : {
              x0: Math.min(box.x0, bounds.x0),
              x1: Math.max(box.x1, bounds.x1),
              y0: Math.min(box.y0, bounds.y0),
              y1: Math.max(box.y1, bounds.y1),
            };
    }
    return { halves, box: whole ? null : box };
  };
  const use = (r: Routed | null, sign: 1 | -1) => {
    if (r === null) return;
    for (const h of r.halves) usage.count[h >> 1]! += sign;
  };

  // Kept cables (incremental runs).
  const kept = new Map<string, Kept>();
  const toRoute = new Set<string>();
  /** The previous Routes of the cables routed again, walked onto the graph where they still fit. */
  const before = new Map<string, Routed>();
  if (previous === undefined) {
    for (const c of cables) toRoute.add(c.id);
  } else {
    const wanted = new Set(affected ?? []);
    const legsById = new Map(previous.routeLegs.map((s) => [s.id, s]));
    for (const c of cables) {
      const old = previous.routes.find((r) => r.cableId === c.id);
      if (old === undefined) {
        toRoute.add(c.id);
        continue;
      }
      const routeLegs = old.legIds.map((id) => legsById.get(id));
      const walked = routeLegs.every((s) => s !== undefined)
        ? walkRoute(graph, c, routeLegs as RouteLeg[], stageOf(c).allowKeepOut)
        : null;
      if (wanted.has(c.id)) {
        toRoute.add(c.id);
        if (walked !== null) before.set(c.id, walked);
      } else if (walked === null) toRoute.add(c.id);
      else {
        kept.set(c.id, { routed: walked, route: old, routeLegs: routeLegs as RouteLeg[] });
        use(walked, 1);
      }
    }
    for (const c of order) if (kept.has(c.id) && rootAt(c, kept.get(c.id)!.routed)) break;
  }

  /*
   * A search sees only the usage inside its box. So a cable whose box holds no edge of another
   * cable whose path changed since its own last search would get the same path again, and its
   * search is skipped. `changes` logs those edges in order; `seen` is where each cable last looked.
   */
  const changes: { edge: number; by: string }[] = [];
  const seen = new Map<string, number>();
  const logChange = (by: string, ...rs: (Routed | null)[]) => {
    for (const r of rs) for (const h of r?.halves ?? []) changes.push({ edge: h >> 1, by });
  };
  const inBox = (box: Bounds, n: number) =>
    graph.x[n]! >= box.x0 && graph.x[n]! <= box.x1 && graph.y[n]! >= box.y0 && graph.y[n]! <= box.y1;
  const stale = (c: RoutingCable, r: Routed) => {
    if (r.box === null) return true;
    for (let i = seen.get(c.id) ?? 0; i < changes.length; i++) {
      const { edge, by } = changes[i]!;
      if (by !== c.id && (inBox(r.box, graph.ea[edge]!) || inBox(r.box, graph.eb[edge]!))) return true;
    }
    return false;
  };

  const paths = new Map<string, Routed | null>();
  const routing = order.filter((c) => toRoute.has(c.id));
  for (const c of routing) {
    let r = routeCable(c);
    if (rootAt(c, r)) r = routeCable(c) ?? r;
    seen.set(c.id, changes.length);
    paths.set(c.id, r);
    use(r, 1);
    logChange(c.id, r);
  }
  const all = () => {
    const m = new Map<string, Routed | null>();
    for (const c of order) m.set(c.id, kept.get(c.id)?.routed ?? paths.get(c.id) ?? null);
    return m;
  };
  let best = new Map(paths);
  let bestCost = totalCost(graph, searcher, order, all(), stageOf, usage);
  // Every cable routed again took its previous path: nothing moved, so a rip-up pass changes nothing.
  const moved = routing.some((c) => {
    const old = before.get(c.id);
    const now = paths.get(c.id) ?? null;
    return old === undefined || now === null || !sameHalves(old, now);
  });
  const passes = previous === undefined ? RIP_UP_PASSES : moved ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    let changed = false;
    for (const c of routing) {
      const old = paths.get(c.id) ?? null;
      if (old === null || !stale(c, old)) continue;
      use(old, -1);
      seen.set(c.id, changes.length);
      const r = routeCable(c) ?? old;
      if (!sameHalves(old, r)) {
        changed = true;
        logChange(c.id, old, r);
      }
      paths.set(c.id, r);
      use(r, 1);
    }
    if (!changed) break;
    const cost = totalCost(graph, searcher, order, all(), stageOf, usage);
    if (cost < bestCost) {
      bestCost = cost;
      best = new Map(paths);
    }
  }

  return output(input, graph, cables, kept, best, bestCost, searcher.expanded - expandedBefore);
}

function sameHalves(a: Routed, b: Routed) {
  return a.halves.length === b.halves.length && a.halves.every((h, i) => h === b.halves[i]);
}

function boundsOf(graph: Graph, a: number, b: number): Bounds {
  return {
    x0: Math.min(graph.x[a]!, graph.x[b]!) - SEARCH_MARGIN_MM,
    x1: Math.max(graph.x[a]!, graph.x[b]!) + SEARCH_MARGIN_MM,
    y0: Math.min(graph.y[a]!, graph.y[b]!) - SEARCH_MARGIN_MM,
    y1: Math.max(graph.y[a]!, graph.y[b]!) + SEARCH_MARGIN_MM,
  };
}

/**
 * The total weighted cost of a set of routes: per edge, the first cable (in routing order) pays
 * it in full and each further cable its stage's shared-edge share; plus every cable's bends.
 */
function totalCost(
  graph: Graph,
  searcher: Searcher,
  order: RoutingCable[],
  paths: Map<string, Routed | null>,
  stageOf: (c: RoutingCable) => Stage,
  usage: Usage,
): number {
  const paid = new Uint8Array(graph.edgeCount);
  const none: Usage = { count: new Int32Array(graph.edgeCount), proposal: new Uint8Array(graph.edgeCount) };
  const shared: Usage = { count: usage.count, proposal: new Uint8Array(graph.edgeCount).fill(1) };
  let total = 0;
  for (const c of order) {
    const r = paths.get(c.id);
    if (r === undefined || r === null) continue;
    const stage = stageOf(c);
    let prev = -1;
    for (const h of r.halves) {
      const e = h >> 1;
      total += searcher.edgeCost(e, stage, paid[e] === 1 ? shared : none);
      paid[e] = 1;
      total += searcher.bendCost(prev, h, stage);
      prev = h;
    }
  }
  return total;
}

/**
 * Follow a saved Route over the graph: its Route leg paths in order, from the cable's start to its
 * end, stepping only along edges that lie on each straight piece. Null when it no longer fits.
 */
function walkRoute(
  graph: Graph,
  cable: RoutingCable,
  routeLegs: RouteLeg[],
  allowKeepOut: boolean,
): Routed | null {
  const start = graph.terminalNode.get(cable.from);
  const end = graph.terminalNode.get(cable.to);
  if (start === undefined || end === undefined) return null;
  const points: P3[] = [];
  for (const s of routeLegs) {
    for (const p of s.path) {
      const last = points[points.length - 1];
      if (last === undefined || last.x !== p.x || last.y !== p.y || last.z !== p.z) points.push(p);
    }
  }
  const pos = (n: number) => pointOf(graph, n);
  const same = (a: P3, b: P3) => a.x === b.x && a.y === b.y && a.z === b.z;
  const d2 = (a: P3, b: P3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  const onPiece = (p: P3, a: P3, b: P3) => {
    const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const ap = { x: p.x - a.x, y: p.y - a.y, z: p.z - a.z };
    const cx = ab.y * ap.z - ab.z * ap.y;
    const cy = ab.z * ap.x - ab.x * ap.z;
    const cz = ab.x * ap.y - ab.y * ap.x;
    const l2 = d2(a, b);
    // Within 2 mm of the line (rounded lattice points of a rotated plan), and between a and b.
    if (cx * cx + cy * cy + cz * cz > 4 * l2) return false;
    const t = ab.x * ap.x + ab.y * ap.y + ab.z * ap.z;
    return t >= 0 && t <= l2;
  };
  const head = (h: number) => headOf(graph, h);
  const halves: number[] = [];
  const visited = new Set<number>([start]);
  // Another cable end on the way is never stepped onto: a route passes beside it, not through it.
  const ends = new Set(graph.terminalNode.values());
  let node = start;
  if (points.length === 0 || !same(pos(start), points[0]!)) return null;
  for (let i = 1; i < points.length; i++) {
    const target = points[i]!;
    const from = points[i - 1]!;
    let guard = 0;
    while (
      !same(pos(node), target) ||
      (i === points.length - 1 && node !== end && !same(pos(end), pos(node)))
    ) {
      if (++guard > 10_000) return null;
      let next = -1;
      let nextDistance = Infinity;
      const here = d2(pos(node), target);
      for (let k = graph.offsets[node]!; k < graph.offsets[node + 1]!; k++) {
        const h = graph.out[k]!;
        if (graph.keepOut[h >> 1] === 1 && !allowKeepOut) continue;
        const m = head(h);
        if (visited.has(m) || (m !== end && ends.has(m))) continue;
        const p = pos(m);
        if (!onPiece(p, from, target)) continue;
        const d = d2(p, target);
        if (d > here) continue;
        // The smallest step that gets no farther: a connector first, then the next node along.
        const step = here - d;
        if (step < nextDistance) {
          nextDistance = step;
          next = h;
        }
      }
      if (next < 0) break;
      halves.push(next);
      node = head(next);
      visited.add(node);
    }
    if (!same(pos(node), target)) return null;
  }
  if (node !== end) {
    const k = [...graph.out.subarray(graph.offsets[node]!, graph.offsets[node + 1]!)].find(
      (h) => head(h) === end,
    );
    if (k === undefined || graph.kind[k >> 1] !== KIND_CONNECTOR) return null;
    halves.push(k);
  }
  return { halves, box: null };
}

function output(
  input: RoutingInput,
  graph: Graph,
  cables: RoutingCable[],
  kept: Map<string, Kept>,
  paths: Map<string, Routed | null>,
  cost: number,
  expanded: number,
): RoutingResult {
  const routes: Route[] = [];
  const routeLegs: RouteLeg[] = [];
  const warnings: Warning[] = [];
  const drillCables = new Map<number, Set<string>>();
  const avoidCables = new Map<number, Set<string>>();
  const pos = (n: number) => pointOf(graph, n);
  const tail = (h: number) => tailOf(graph, h);
  const head = (h: number) => headOf(graph, h);
  let totalLengthMm = 0;
  let atticLengthMm = 0;
  let trunkLengthMm = 0;
  const lengthByCircuitMm: Record<string, number> = {};
  const lengthByCableMm: Record<string, number> = {};
  let noRouteCount = 0;

  for (const cable of cables) {
    // A Waypoint in a Keep-out area lets its cable through the area (at ×1000); say so.
    const inKeepOut = (graph.waypoints.get(cable.id) ?? []).filter((w) => w.inKeepOut).map((w) => w.id);
    if (inKeepOut.length > 0) {
      warnings.push({
        ruleId: "route-through-keep-out",
        severity: "warning",
        objectIds: [cable.id, ...inKeepOut.sort(compareIds)],
        message: "Route through keep-out",
        suggestedFix: "Delete Waypoint",
      });
    }
    const keep = kept.get(cable.id);
    const routed = keep?.routed ?? paths.get(cable.id) ?? null;
    if (routed === null) {
      noRouteCount++;
      warnings.push({
        ruleId: "no-route-found",
        severity: "error",
        objectIds: [cable.id],
        message: "No route found",
        suggestedFix: "Add a Waypoint or change an Avoid area to Keep-out",
      });
      continue;
    }
    for (const h of routed.halves) {
      const e = h >> 1;
      const len = graph.realLen[e]!;
      totalLengthMm += len;
      lengthByCircuitMm[cable.circuitId] = (lengthByCircuitMm[cable.circuitId] ?? 0) + len;
      lengthByCableMm[cable.id] = (lengthByCableMm[cable.id] ?? 0) + len;
      if (graph.kind[e] === KIND_ATTIC) {
        atticLengthMm += len;
        if (graph.areaKind[e] === AREA_TRUNK) trunkLengthMm += len;
        if (graph.areaKind[e] === AREA_AVOID) addTo(avoidCables, e, cable.id);
      }
      if (graph.drill[e]! >= 0) addTo(drillCables, graph.drill[e]!, cable.id);
    }
    if (keep !== undefined) {
      routes.push(keep.route);
      routeLegs.push(...keep.routeLegs);
      continue;
    }
    const id = routeId(cable.id);
    const locked = new Set(
      (graph.waypoints.get(cable.id) ?? []).map((w) => {
        const p = pos(w.node);
        return `${p.x},${p.y},${p.z}`;
      }),
    );
    const pieces: { kind: number; path: P3[] }[] = [];
    for (const h of routed.halves) {
      const e = h >> 1;
      const kind = graph.kind[e]!;
      if (kind === KIND_CONNECTOR || graph.realLen[e] === 0) continue;
      const last = pieces[pieces.length - 1];
      if (last !== undefined && last.kind === kind) last.path.push(pos(head(h)));
      else pieces.push({ kind, path: [pos(tail(h)), pos(head(h))] });
    }
    const counts = SEGMENT_KINDS.map(() => 0);
    const legIds: string[] = [];
    for (const piece of pieces) {
      const path = straighten(piece.path, locked);
      if (path.length < 2) continue;
      const kindName = SEGMENT_KINDS[piece.kind]!;
      const sid = routeLegId(id, kindName, ++counts[piece.kind]!);
      legIds.push(sid);
      routeLegs.push({ id: sid, routeId: id, kind: kindName, path });
    }
    routes.push({ id, cableId: cable.id, legIds, waypointIds: cable.waypoints.map((w) => w.id) });
  }

  const levels = new Map(input.levels.map((l) => [l.id, l]));
  for (const t of [...input.terminals].sort((a, b) => compareIds(a.id, b.id))) {
    if (t.kind !== "box") continue;
    const level = levels.get(t.levelId);
    if (level !== undefined && t.at.z > level.ceilingMm) {
      warnings.push({
        ruleId: "box-in-attic",
        severity: "warning",
        objectIds: [t.id],
        message: "Box in the attic",
        suggestedFix: "Move box into the upper wall zone",
      });
    }
  }

  const drillPoints: DrillPoint[] = [...drillCables]
    .map(([i, ids]) => {
      const d = graph.drills[i]!;
      return {
        id: d.id,
        kind: d.kind,
        surfaceId: d.surfaceId,
        position: d.at,
        cableIds: [...ids].sort(compareIds),
      };
    })
    .sort((a, b) => compareIds(a.id, b.id));

  const crossings = crossingsOf(graph, avoidCables, pos);
  return {
    routes: routes.sort((a, b) => compareIds(a.id, b.id)),
    routeLegs: routeLegs.sort((a, b) => compareIds(a.id, b.id)),
    drillPoints,
    crossings,
    warnings,
    summary: {
      totalLengthMm,
      atticLengthMm,
      trunkLengthMm,
      drillPointCount: drillPoints.length,
      noRouteCount,
      lengthByCircuitMm,
      lengthByCableMm,
    },
    cost,
    expanded,
  };
}

function addTo(map: Map<number, Set<string>>, key: number, id: string) {
  let set = map.get(key);
  if (set === undefined) map.set(key, (set = new Set()));
  set.add(id);
}

/** Drop the inner points of straight runs (exactly collinear in integer mm, same direction), but not the points in `keep` (Waypoints). */
function straighten(path: P3[], keep: ReadonlySet<string>): P3[] {
  const out: P3[] = [];
  for (const p of path) {
    const last = out[out.length - 1];
    if (last !== undefined && last.x === p.x && last.y === p.y && last.z === p.z) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2]!;
      const b = last!;
      const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
      const v = { x: p.x - b.x, y: p.y - b.y, z: p.z - b.z };
      const collinear =
        u.y * v.z - u.z * v.y === 0 && u.z * v.x - u.x * v.z === 0 && u.x * v.y - u.y * v.x === 0;
      if (collinear && u.x * v.x + u.y * v.y + u.z * v.z > 0 && !keep.has(`${b.x},${b.y},${b.z}`)) out.pop();
    }
    out.push(p);
  }
  return out;
}

/** The Avoid-area edges in use, grouped into connected pieces per area. */
function crossingsOf(graph: Graph, avoid: Map<number, Set<string>>, pos: (n: number) => P3): Crossing[] {
  // Union-find over (area, node), so pieces of different areas stay apart.
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const keyOf = (e: number, n: number) => `${graph.area[e]}:${n}`;
  const edges = [...avoid.keys()].sort((a, b) => a - b);
  for (const e of edges) {
    const ka = keyOf(e, graph.ea[e]!);
    const kb = keyOf(e, graph.eb[e]!);
    if (!parent.has(ka)) parent.set(ka, ka);
    if (!parent.has(kb)) parent.set(kb, kb);
    const ra = find(ka);
    const rb = find(kb);
    if (ra !== rb) parent.set(rb, ra);
  }
  const groups = new Map<string, number[]>();
  for (const e of edges) {
    const root = find(keyOf(e, graph.ea[e]!));
    const list = groups.get(root) ?? [];
    list.push(e);
    groups.set(root, list);
  }
  const out: Crossing[] = [];
  for (const list of groups.values()) {
    const areaId = graph.areaIds[graph.area[list[0]!]!]!;
    const ids = new Set<string>();
    let lengthMm = 0;
    const pieces: [P3, P3][] = [];
    let min: P3 | null = null;
    for (const e of list) {
      for (const id of avoid.get(e)!) ids.add(id);
      lengthMm += graph.realLen[e]!;
      const a = pos(graph.ea[e]!);
      const b = pos(graph.eb[e]!);
      pieces.push([a, b]);
      for (const p of [a, b]) if (min === null || p.x < min.x || (p.x === min.x && p.y < min.y)) min = p;
    }
    out.push({
      id: deriveId("crossing", areaId, min!.x, min!.y),
      areaId,
      cableIds: [...ids].sort(compareIds),
      lengthMm,
      pieces,
    });
  }
  return out.sort((a, b) => compareIds(a.id, b.id));
}
