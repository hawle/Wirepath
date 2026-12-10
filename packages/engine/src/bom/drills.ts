import { compareIds } from "../ids.ts";
import { buildGraph, KIND_WALL_ZONE, type Graph } from "../routing/graph.ts";
import { routingInputOf, type RoutingInput } from "../routing/input.ts";
import { outerWallFaceIds } from "../rooms.ts";
import type { Plan } from "../schema.ts";
import type { P3, Segment, SegmentKind } from "./segments.ts";

/*
 * Drill points (PRD #256 story 22; spec "Bill of materials" → Drill points): the holes the saved
 * Route legs pass, merged where several cables pass one hole as in Milestone 4 (the router's graph
 * names each hole by where it is and the ceiling or Wall it passes). A hole is passed when a leg's
 * straight piece runs through the graph's hole position: a Drop that rises through a ceiling hole,
 * a Wall zone leg or Device stub that runs through a Wall. The kind follows what the hole goes
 * through: a ceiling, or a Wall, which is an exterior Wall when one of its faces is an outer face
 * of its Level (`outerWallFaceIds`) and a partition Wall otherwise. The drill size is the outer Ø of the Conduit of the Segment through the hole
 * + 10 mm, one hole per Conduit laid side by side. Derived, never saved.
 */

export type DrillKind = "ceiling" | "partition-wall" | "exterior-wall";

/** The drill kinds in BOM order. */
export const DRILL_KINDS: readonly DrillKind[] = ["ceiling", "partition-wall", "exterior-wall"];

/** A hole bigger than its Conduit by this much (mm) takes the Conduit through. */
export const DRILL_OVERSIZE_MM = 10;

export interface BomDrillPoint {
  /** `drill:ceiling:<level>:<x>:<y>` or `drill:<wall>:<x>:<y>:<z>`, as the router names it. */
  readonly id: string;
  readonly kind: DrillKind;
  /** The Level whose ceiling, or the Wall, it passes. */
  readonly surfaceId: string;
  readonly position: P3;
  /** The cables through it, by id. */
  readonly cableIds: readonly string[];
  /** The Segment whose Conduit goes through it (the one with the widest Conduit when several meet there). */
  readonly segment: number | null;
  /** Holes to drill here: the Conduits side by side through it; 0 when no Conduit fits. */
  readonly holes: number;
  /** The drill size in mm: the Conduit's outer Ø + 10, rounded up; null when no Conduit holds the cables. */
  readonly drillMm: number | null;
}

/** One line of the section: `Ceiling, Ø 35 drill × 6`. */
export interface DrillRow {
  readonly kind: DrillKind;
  /** Null: no Conduit fits, so there is no size to bring. */
  readonly drillMm: number | null;
  /** Holes to drill. */
  readonly holes: number;
  /** Drill points with this kind and size. */
  readonly points: number;
}

export interface DrillSection {
  /** By id. */
  readonly points: readonly BomDrillPoint[];
  /** By kind, then size, the unsized last. */
  readonly rows: readonly DrillRow[];
  /** Holes to drill over all rows. */
  readonly totalHoles: number;
}

/** A leg piece this close (mm) to a Wall hole's position runs through it (the router rounds its middle). */
const ON_MM = 1;
/** Ceiling holes sit on a node of the graph: a piece must pass within this much (a box 1 mm off is another hole). */
const ON_CEILING_MM = 0.5;
const BUCKET_MM = 1000;

/** The kind of a hole the router's graph names: a ceiling, or the Wall it passes by that Wall's own faces. */
function kindsOfHoles(plan: Plan): (hole: { kind: "ceiling" | "wall"; surfaceId: string }) => DrillKind {
  const levelOfFace = new Map(plan.wallFaces.map((f) => [f.id, f.levelId]));
  const outer = new Map<string, ReadonlySet<string>>();
  const wallById = new Map(plan.walls.map((w) => [w.id, w]));
  return (hole) => {
    if (hole.kind === "ceiling") return "ceiling";
    const wall = wallById.get(hole.surfaceId);
    const exterior = (wall?.faceIds ?? []).some((face) => {
      const levelId = levelOfFace.get(face);
      if (levelId === undefined) return false;
      if (!outer.has(levelId)) outer.set(levelId, outerWallFaceIds(plan, levelId));
      return outer.get(levelId)!.has(face);
    });
    return exterior ? "exterior-wall" : "partition-wall";
  };
}

/** Distance from `at` to the piece p→q, and where along it (0…1). */
function along(p: P3, q: P3, at: P3): { dist: number; t: number } {
  const d = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
  const len2 = d.x * d.x + d.y * d.y + d.z * d.z;
  const v = { x: at.x - p.x, y: at.y - p.y, z: at.z - p.z };
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (v.x * d.x + v.y * d.y + v.z * d.z) / len2));
  return { dist: Math.hypot(v.x - t * d.x, v.y - t * d.y, v.z - t * d.z), t };
}

/**
 * The partition holes a straight plain run along Wall zone edges also covers end to end: where a
 * Wall crossing and a run along another face are the same line, the run costs no Drill point, so
 * the router takes it and nothing is drilled there.
 */
function holesRunAround(graph: Graph): Set<number> {
  const next = new Map<number, number[]>();
  const ends = new Map<number, [number, number]>();
  for (let e = 0; e < graph.ea.length; e++) {
    if (graph.kind[e] !== KIND_WALL_ZONE) continue;
    const [a, b] = [graph.ea[e]!, graph.eb[e]!];
    if (graph.drill[e]! >= 0) {
      if (graph.drills[graph.drill[e]!]!.kind === "wall" && !ends.has(graph.drill[e]!))
        ends.set(graph.drill[e]!, [a, b]);
      continue;
    }
    for (const [u, v] of [
      [a, b],
      [b, a],
    ] as const)
      next.set(u, [...(next.get(u) ?? []), v]);
  }
  const at = (n: number) => ({ x: graph.x[n]!, y: graph.y[n]!, z: graph.z[n]! });
  const covered = new Set<number>();
  for (const [drill, [a, b]] of ends) {
    const [A, B] = [at(a), at(b)];
    const d = { x: B.x - A.x, y: B.y - A.y, z: B.z - A.z };
    const len2 = d.x * d.x + d.y * d.y + d.z * d.z;
    const seen = new Set<number>([a]);
    const stack = [a];
    while (stack.length > 0 && !covered.has(drill)) {
      const cur = stack.pop()!;
      for (const n of next.get(cur) ?? []) {
        if (seen.has(n)) continue;
        const v = at(n);
        const w = { x: v.x - A.x, y: v.y - A.y, z: v.z - A.z };
        const t = (w.x * d.x + w.y * d.y + w.z * d.z) / len2;
        const cross = [d.y * w.z - d.z * w.y, d.z * w.x - d.x * w.z, d.x * w.y - d.y * w.x];
        if (t <= 0 || t > 1 + 1e-9 || cross.some((c) => Math.abs(c) > 1e-6)) continue;
        if (n === b) covered.add(drill);
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return covered;
}

const cellOf = (x: number, y: number) => `${Math.floor(x / BUCKET_MM)},${Math.floor(y / BUCKET_MM)}`;

/**
 * The routing input as far as the holes go: everything but the cable ends' and Cables' own IDs.
 * The holes and the edges past them follow where things are, not what they are called, and an
 * edit that only renames a box (a Cross-section change gives its room's junction box a new ID)
 * keeps them. The order stays, so a rename that reorders the ends counts as another building.
 */
const holesKey = (input: RoutingInput) =>
  JSON.stringify({
    ...input,
    terminals: input.terminals.map(({ id: _, ...where }) => where),
    cables: input.cables.map((c) => c.waypoints),
  });

let lastHoles: { key: string; graph: Graph; runAround: Set<number> } | null = null;

/**
 * The router's graph of the Plan and the holes a plain run covers. Building the graph is most of
 * the section's time, so the last one is kept (a memo: the same key gives the same holes) and the
 * BOM after an edit or a routing result that leaves the building as it was skips it.
 */
function holesOf(plan: Plan): { graph: Graph; runAround: Set<number> } {
  const input = routingInputOf(plan);
  const key = holesKey(input);
  if (lastHoles?.key !== key) {
    const graph = buildGraph(input);
    lastHoles = { key, graph, runAround: holesRunAround(graph) };
  }
  return lastHoles;
}

/** The BOM's Drill points section, from the saved Route legs and the Segments. */
export function drillSection(plan: Plan, segments: readonly Segment[]): DrillSection {
  const { graph, runAround } = holesOf(plan);
  const drills = graph.drills;
  const buckets = new Map<string, number[]>();
  drills.forEach((d, i) => {
    const k = cellOf(d.at.x, d.at.y);
    let list = buckets.get(k);
    if (list === undefined) buckets.set(k, (list = []));
    list.push(i);
  });

  const cableOfRoute = new Map(plan.routes.map((r) => [r.id, r.cableId]));
  const kindOf = kindsOfHoles(plan);
  /** Per hole: the Segment kinds of the legs that pass it and the cables through it. */
  const passed = new Map<number, { legKinds: Set<SegmentKind>; cables: Set<string> }>();
  for (const leg of plan.routeLegs) {
    const cableId = cableOfRoute.get(leg.routeId);
    if (cableId === undefined || leg.kind === "attic") continue;
    for (let i = 1; i < leg.path.length; i++) {
      const p = leg.path[i - 1]!;
      const q = leg.path[i]!;
      const zLow = Math.min(p.z, q.z);
      const zHigh = Math.max(p.z, q.z);
      for (
        let bx = Math.floor((Math.min(p.x, q.x) - ON_MM) / BUCKET_MM);
        bx <= Math.floor((Math.max(p.x, q.x) + ON_MM) / BUCKET_MM);
        bx++
      )
        for (
          let by = Math.floor((Math.min(p.y, q.y) - ON_MM) / BUCKET_MM);
          by <= Math.floor((Math.max(p.y, q.y) + ON_MM) / BUCKET_MM);
          by++
        )
          for (const h of buckets.get(`${bx},${by}`) ?? []) {
            const d = drills[h]!;
            const hit = along(p, q, d.at);
            if (hit.dist > (d.kind === "ceiling" ? ON_CEILING_MM : ON_MM)) continue;
            if (d.kind === "ceiling") {
              // A Drop that rises from the hole (or through it); one that only ends there does not pass it.
              if (leg.kind !== "drop" || !(d.at.z < zHigh - ON_MM && d.at.z >= zLow - ON_MM)) continue;
            } else if (leg.kind !== "device-stub" && leg.kind !== "wall-zone") continue;
            if (runAround.has(h) && leg.kind === "wall-zone") continue;
            if (d.kind === "wall") {
              // Through the Wall: the hole lies strictly inside the piece.
              const len = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
              if (hit.t * len <= ON_MM || (1 - hit.t) * len <= ON_MM) continue;
            }
            const entry = passed.get(h) ?? { legKinds: new Set<SegmentKind>(), cables: new Set<string>() };
            entry.legKinds.add(leg.kind);
            entry.cables.add(cableId);
            passed.set(h, entry);
          }
    }
  }

  const points: BomDrillPoint[] = [...passed]
    .map(([i, { legKinds, cables }]): BomDrillPoint => {
      const d = drills[i]!;
      const kind = kindOf(d);
      const cableIds = [...cables].sort(compareIds);
      // The Segment through the hole: of its kind, a piece within 1 mm of it (Segments snap points
      // that close together), carrying all its cables and as few others as possible; then the
      // closest piece, the widest Conduit, the lowest number.
      const ranked = segments
        .filter((s) => legKinds.has(s.kind) && s.cableIds.some((c) => cables.has(c)))
        .map((s) => ({
          s,
          dist: Math.min(...s.pieces.map(([a, b]) => along(a, b, d.at).dist)),
          missing: cableIds.filter((c) => !s.cableIds.includes(c)).length,
          extra: s.cableIds.filter((c) => !cables.has(c)).length,
        }))
        .filter((c) => c.dist <= ON_MM)
        .sort(
          (a, b) =>
            Number(a.missing > 0) - Number(b.missing > 0) ||
            a.extra - b.extra ||
            a.dist - b.dist ||
            (b.s.conduit?.outerDiameterMm ?? 0) - (a.s.conduit?.outerDiameterMm ?? 0) ||
            (b.s.conduit?.count ?? 0) - (a.s.conduit?.count ?? 0) ||
            a.s.number - b.s.number,
        );
      const through = ranked[0]?.s;
      const conduit = through?.conduit ?? null;
      return {
        id: d.id,
        kind,
        surfaceId: d.surfaceId,
        position: d.at,
        cableIds,
        segment: through?.number ?? null,
        holes: conduit?.count ?? 0,
        drillMm: conduit === null ? null : Math.ceil(conduit.outerDiameterMm + DRILL_OVERSIZE_MM - 1e-9),
      };
    })
    .sort((a, b) => compareIds(a.id, b.id));

  const rows = new Map<string, { kind: DrillKind; drillMm: number | null; holes: number; points: number }>();
  for (const p of points) {
    const k = `${p.kind}|${p.drillMm}`;
    const row = rows.get(k) ?? { kind: p.kind, drillMm: p.drillMm, holes: 0, points: 0 };
    // A hole nothing fits is still one hole to drill, size to be decided.
    row.holes += Math.max(p.holes, 1);
    row.points++;
    rows.set(k, row);
  }
  const sorted = [...rows.values()].sort(
    (a, b) =>
      DRILL_KINDS.indexOf(a.kind) - DRILL_KINDS.indexOf(b.kind) ||
      (a.drillMm ?? Infinity) - (b.drillMm ?? Infinity),
  );
  return { points, rows: sorted, totalHoles: sorted.reduce((s, r) => s + r.holes, 0) };
}
