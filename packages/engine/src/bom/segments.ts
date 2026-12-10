import { conductors } from "../conductors.ts";
import { deriveId } from "../derived-ids.ts";
import { pointInRing } from "../geometry.ts";
import { compareIds } from "../ids.ts";
import { levelsByElevation } from "../levels.ts";
import { buildRoutingInput, type RoutingStretch } from "../routing/input.ts";
import type { BomSettings, CableKind, ConduitDuty, ConduitType, Plan } from "../schema.ts";
import { typeOrder } from "./cables.ts";
import { dutyOf, fillLimits, fitConduit, type ConduitFit } from "./conduit.ts";
import { circuitOrder, type RoutedCables } from "./routed.ts";

/*
 * Segments (PRD #256 stories 24–26; spec "Bill of materials" → Segments; CONTEXT.md "Segment"):
 * every stretch where the same set of cables lies together, derived from where the saved Route
 * legs coincide, never saved. Each Route leg's straight pieces are split at every other leg's
 * point lying on them, so cables sharing a stretch get the same pieces ("atoms"); atoms of one
 * kind and one cable set that meet end to end, with nothing else of that set there, are one Segment.
 * A Segment ends wherever a cable joins or leaves, or where the kind changes (a Drop at its Drill
 * point, a Device stub at the zone).
 */

export interface P3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A Route leg kind, with the attic's Crossings and the Wall zone's Ceiling runs told apart. */
export type SegmentKind = "attic" | "crossing" | "drop" | "wall-zone" | "device-stub" | "ceiling-run";

/** Which way a Wall face looks out of its room, plan north up (north is −y). */
export type WallSide = "north" | "east" | "south" | "west";

/**
 * Where a Segment is, for its place name: the room it is above (attic, Crossing), in (Ceiling
 * run) or on whose Wall face it runs (Drop, Wall zone, Device stub; `side` is that face's
 * direction out of the room). A Drop to a ceiling device has no face. `room` is null outside
 * every room.
 */
export interface SegmentPlace {
  readonly spaceId: string | null;
  readonly room: string | null;
  readonly side?: WallSide;
}

/** The cables of one type in a Segment: `cables` of them (a cable passing twice counts twice), `wires` round items in the Conduit. */
export interface SegmentCables {
  readonly typeId: string;
  readonly cables: number;
  readonly wires: number;
}

export interface Segment {
  /** `segment:<kind>:<its first piece's ends>`, stable while the geometry stays. */
  readonly id: string;
  /** Shown as `#1`, `#2`…; follows the geometry, so a re-route may renumber. */
  readonly number: number;
  readonly kind: SegmentKind;
  /** The Level it is on: an attic Segment is on the top Level, the others on the Level of their lowest point. */
  readonly levelId: string;
  readonly place: SegmentPlace;
  /** Along the route, in 3D. */
  readonly lengthMm: number;
  /** The cables lying here, in BOM order. */
  readonly cableIds: readonly string[];
  /** Per cable type, most cables first: "4 × 3×2.5 + 2 × 3×1.5". */
  readonly cables: readonly SegmentCables[];
  /** Its straight pieces end to end, in order. */
  readonly pieces: readonly (readonly [P3, P3])[];
  /** Its longest straight piece and a Route leg that runs it (what Show on plan picks). */
  readonly longest: { readonly a: P3; readonly b: P3; readonly legId: string };
  /** Its grade by place (Project settings → BOM). */
  readonly duty: ConduitDuty;
  /** The suggested Conduit, or null when no catalog size of its grade holds its cables. */
  readonly conduit: ConduitFit | null;
}

export interface SegmentSection {
  /** In number order. */
  readonly segments: readonly Segment[];
  /** Each routed cable's Segment numbers, in the order its route runs through them. */
  readonly ofCable: ReadonlyMap<string, readonly number[]>;
}

/** A point this close (mm) to a straight piece lies on it. */
const ON_LINE_MM = 1;
/** Bucket size (plan mm) of the point index. */
const BUCKET_MM = 1000;
/** A Drop or stub this close (plan mm) to a room face runs on it; farther, it is in the room (a ceiling device). */
const ON_FACE_MM = 300;

const key = (p: P3) => `${p.x},${p.y},${p.z}`;
const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const ATTIC_KINDS: ReadonlySet<SegmentKind> = new Set(["attic", "crossing"]);

interface Atom {
  readonly key: string;
  readonly a: P3;
  readonly b: P3;
  kind: SegmentKind;
  /** Each cable here, with how many times its route passes (one that doubles back to a Waypoint lies here twice). */
  readonly cables: Map<string, number>;
  /** Per cable, the Route leg it runs here in. */
  readonly legOf: Map<string, string>;
}

/** Points of every leg, bucketed in plan, to find the ones on a piece. */
function pointIndex(points: readonly P3[]) {
  const buckets = new Map<string, P3[]>();
  for (const p of points) {
    const k = `${Math.floor(p.x / BUCKET_MM)},${Math.floor(p.y / BUCKET_MM)}`;
    let list = buckets.get(k);
    if (list === undefined) buckets.set(k, (list = []));
    list.push(p);
  }
  /** The points strictly inside p→q (within ON_LINE_MM of it), in order from p. */
  return (p: P3, q: P3): P3[] => {
    const d = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
    const len2 = d.x * d.x + d.y * d.y + d.z * d.z;
    const found: [number, P3][] = [];
    const x0 = Math.floor((Math.min(p.x, q.x) - ON_LINE_MM) / BUCKET_MM);
    const x1 = Math.floor((Math.max(p.x, q.x) + ON_LINE_MM) / BUCKET_MM);
    const y0 = Math.floor((Math.min(p.y, q.y) - ON_LINE_MM) / BUCKET_MM);
    const y1 = Math.floor((Math.max(p.y, q.y) + ON_LINE_MM) / BUCKET_MM);
    for (let i = x0; i <= x1; i++)
      for (let j = y0; j <= y1; j++)
        for (const r of buckets.get(`${i},${j}`) ?? []) {
          const v = { x: r.x - p.x, y: r.y - p.y, z: r.z - p.z };
          const t = (v.x * d.x + v.y * d.y + v.z * d.z) / len2;
          if (t <= 0 || t >= 1) continue;
          const cx = d.y * v.z - d.z * v.y;
          const cy = d.z * v.x - d.x * v.z;
          const cz = d.x * v.y - d.y * v.x;
          if (cx * cx + cy * cy + cz * cz > ON_LINE_MM * ON_LINE_MM * len2) continue;
          found.push([t, r]);
        }
    return found.sort((u, w) => u[0] - w[0] || compareIds(key(u[1]), key(w[1]))).map(([, r]) => r);
  };
}

/** The Level an absolute height is on: the highest whose floor is at or below it (else the lowest). */
function levelAt(levels: readonly Plan["levels"][number][], z: number) {
  let found = levels[0]!;
  for (const l of levels) if (l.elevationMm <= z) found = l;
  return found;
}

const KIND_RANK: Record<CableKind, number> = {
  feeder: 0,
  "hub-link": 1,
  "chain-hop": 2,
  "switch-cable": 3,
  direct: 4,
};

/**
 * The order Segments are numbered by: Circuits in board order, then each Circuit's cables from the
 * board outwards (the Feeder, then Hub links and the rest by how many cables they are from the
 * board), then cable kind and id.
 */
function walkOrder(plan: Plan, routed: RoutedCables) {
  const byCircuit = circuitOrder(plan);
  const depth = new Map<string, number>();
  const circuits = new Map<string, Plan["cables"]>();
  for (const c of plan.cables) circuits.set(c.circuitId, [...(circuits.get(c.circuitId) ?? []), c]);
  for (const cables of circuits.values()) {
    // Breadth first over the Circuit's cable ends, from the board.
    const reached = new Map<string, number>();
    let frontier = [...routed.boardIds].filter((id) => cables.some((c) => c.from === id || c.to === id));
    frontier.forEach((id) => reached.set(id, 0));
    for (let d = 0; frontier.length > 0; d++) {
      const next: string[] = [];
      for (const c of cables) {
        for (const [p, q] of [
          [c.from, c.to],
          [c.to, c.from],
        ] as const) {
          if (reached.get(p) !== d) continue;
          if (!depth.has(c.id)) depth.set(c.id, d);
          if (!reached.has(q)) {
            reached.set(q, d + 1);
            next.push(q);
          }
        }
      }
      frontier = next;
    }
  }
  return [...routed.cables].sort(
    (a, b) =>
      byCircuit(a.cable.circuitId, b.cable.circuitId) ||
      (depth.get(a.cable.id) ?? Infinity) - (depth.get(b.cable.id) ?? Infinity) ||
      KIND_RANK[a.cable.kind] - KIND_RANK[b.cable.kind] ||
      compareIds(a.cable.id, b.cable.id),
  );
}

/** Direction out of a room across a room face, plan north up. */
function sideOf(
  stretch: RoutingStretch,
  ring: Plan["spaces"][number] & { kind: "room" | "attic" },
): WallSide {
  const { a, b } = stretch;
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const inward = pointInRing({ x: mid.x + n.x * 50, y: mid.y + n.y * 50 }, ring.polygon.outline) ? 1 : -1;
  const out = { x: -n.x * inward, y: -n.y * inward };
  if (Math.abs(out.x) >= Math.abs(out.y)) return out.x > 0 ? "east" : "west";
  return out.y < 0 ? "north" : "south";
}

/** The Plan's Segments. Pure; the same for the Plan's arrays in any order. */
export function segmentSection(plan: Plan, routed: RoutedCables, settings: BomSettings): SegmentSection {
  const levels = levelsByElevation(plan);
  if (levels.length === 0 || routed.cables.length === 0) return { segments: [], ofCable: new Map() };
  const top = levels[levels.length - 1]!;
  const legsById = new Map(plan.routeLegs.map((l) => [l.id, l]));
  const routeOf = new Map(plan.routes.map((r) => [r.cableId, r]));
  const legsOf = (cableId: string) =>
    (routeOf.get(cableId)?.legIds ?? []).flatMap((id) => legsById.get(id) ?? []);

  // Every leg point, and where attic pieces cross an Avoid area's edge (so a Crossing is a
  // Segment of its own), then each leg's pieces split at the points on them.
  const avoid = plan.atticAreas.filter((a) => a.kind === "avoid" && a.levelId === top.id);
  const points = new Map<string, P3>();
  for (const { cable } of routed.cables)
    for (const leg of legsOf(cable.id)) {
      for (const p of leg.path) points.set(key(p), p);
      if (leg.kind !== "attic") continue;
      for (let i = 1; i < leg.path.length; i++)
        for (const area of avoid)
          for (const p of edgeCrossings(leg.path[i - 1]!, leg.path[i]!, area.polygon)) points.set(key(p), p);
    }
  const inside = pointIndex([...points.values()].sort((p, q) => compareIds(key(p), key(q))));
  const atoms = new Map<string, Atom>();
  /** Per cable, its atoms in route order. */
  const visits = new Map<string, string[]>();
  for (const { cable } of routed.cables) {
    const seen: string[] = [];
    visits.set(cable.id, seen);
    for (const leg of legsOf(cable.id)) {
      for (let i = 1; i < leg.path.length; i++) {
        const p = leg.path[i - 1]!;
        const q = leg.path[i]!;
        if (dist(p, q) === 0) continue;
        const stops = [p, ...inside(p, q), q];
        for (let j = 1; j < stops.length; j++) {
          const [a, b] =
            compareIds(key(stops[j - 1]!), key(stops[j]!)) <= 0
              ? [stops[j - 1]!, stops[j]!]
              : [stops[j]!, stops[j - 1]!];
          const k = `${leg.kind}|${key(a)}|${key(b)}`;
          let atom = atoms.get(k);
          if (atom === undefined)
            atoms.set(k, (atom = { key: k, a, b, kind: leg.kind, cables: new Map(), legOf: new Map() }));
          atom.cables.set(cable.id, (atom.cables.get(cable.id) ?? 0) + 1);
          if (!atom.legOf.has(cable.id)) atom.legOf.set(cable.id, leg.id);
          seen.push(k);
        }
      }
    }
  }

  // Crossings (attic pieces inside an Avoid area) and Ceiling runs (wall-zone pieces level at a ceiling).
  for (const atom of atoms.values()) {
    const mid = { x: (atom.a.x + atom.b.x) / 2, y: (atom.a.y + atom.b.y) / 2 };
    if (atom.kind === "attic" && avoid.some((area) => pointInRing(mid, area.polygon))) atom.kind = "crossing";
    if (atom.kind === "wall-zone" && atom.a.z === atom.b.z) {
      const level = levelAt(levels, atom.a.z);
      if (atom.a.z >= level.elevationMm + level.ceilingHeightMm - ON_LINE_MM) atom.kind = "ceiling-run";
    }
  }

  // Atoms of one kind and cable set, meeting two at a point, are one Segment.
  const setKey = (atom: Atom) =>
    `${atom.kind}|${[...atom.cables]
      .map(([id, n]) => `${id}*${n}`)
      .sort(compareIds)
      .join(" ")}`;
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const sortedAtoms = [...atoms.values()].sort((p, q) => compareIds(p.key, q.key));
  const atNode = new Map<string, Atom[]>();
  for (const atom of sortedAtoms) {
    parent.set(atom.key, atom.key);
    for (const p of [atom.a, atom.b]) atNode.set(key(p), [...(atNode.get(key(p)) ?? []), atom]);
  }
  for (const here of atNode.values()) {
    const bySet = new Map<string, Atom[]>();
    for (const atom of here) bySet.set(setKey(atom), [...(bySet.get(setKey(atom)) ?? []), atom]);
    for (const pair of bySet.values()) {
      if (pair.length !== 2) continue;
      const [ra, rb] = [find(pair[0]!.key), find(pair[1]!.key)];
      if (ra !== rb) parent.set(compareIds(ra, rb) <= 0 ? rb : ra, compareIds(ra, rb) <= 0 ? ra : rb);
    }
  }
  const groups = new Map<string, Atom[]>();
  for (const atom of sortedAtoms) {
    const root = find(atom.key);
    groups.set(root, [...(groups.get(root) ?? []), atom]);
  }

  // First visit of each Segment along the walk from the board, for the numbers.
  const groupOf = new Map<string, string>();
  for (const [root, list] of groups) for (const atom of list) groupOf.set(atom.key, root);
  const firstVisit = new Map<string, number>();
  let step = 0;
  for (const { cable } of walkOrder(plan, routed))
    for (const k of visits.get(cable.id) ?? []) {
      const root = groupOf.get(k)!;
      if (!firstVisit.has(root)) firstVisit.set(root, step);
      step++;
    }

  const stretches = buildRoutingInput(plan).stretches;
  const rooms = plan.spaces.filter(
    (s): s is Extract<Plan["spaces"][number], { kind: "room" }> => s.kind === "room",
  );
  const order = new Map(routed.cables.map(({ cable }, i) => [cable.id, i]));
  const typeOf = new Map(plan.cables.map((c) => [c.id, c.type]));
  const catalogTypes = new Map(plan.catalog.cableTypes.map((t) => [t.id, t]));
  const levelIndex = new Map(levels.map((l, i) => [l.id, i]));
  const limits = fillLimits(settings);
  const conduitsOf = new Map<ConduitDuty, ConduitType[]>();
  for (const c of plan.catalog.conduitTypes) conduitsOf.set(c.duty, [...(conduitsOf.get(c.duty) ?? []), c]);

  const raw = [...groups].map(([root, list]) => {
    const first = list[0]!;
    const kind = first.kind;
    const pieces = walk(list);
    const longest = pieces.reduce((m, p) => (dist(p[0], p[1]) > dist(m[0], m[1]) ? p : m), pieces[0]!);
    const cableIds = [...first.cables.keys()].sort((a, b) => order.get(a)! - order.get(b)!);
    // A Route leg of the first cable that runs the longest piece.
    const legId =
      list.find((atom) => onPiece(atom, longest))?.legOf.get(cableIds[0]!) ?? first.legOf.get(cableIds[0]!)!;
    const minZ = Math.min(...list.flatMap((atom) => [atom.a.z, atom.b.z]));
    const level = ATTIC_KINDS.has(kind) ? top : levelAt(levels, minZ);
    const mid = { x: (longest[0].x + longest[1].x) / 2, y: (longest[0].y + longest[1].y) / 2 };
    const duty = dutyOf(kind, settings);
    // One round item per Sheathed cable, one per wire of Single cores, as often as the route passes.
    const diameters = [...first.cables].flatMap(([id, times]) => {
      const type = catalogTypes.get(typeOf.get(id)!);
      return Array<number>(times * wiresOf(plan, id, type)).fill(type?.outerDiameterMm ?? 0);
    });
    return {
      root,
      kind,
      levelId: level.id,
      place: placeOf(kind, level.id, mid, rooms, stretches),
      lengthMm: list.reduce((s, atom) => s + dist(atom.a, atom.b), 0),
      cableIds,
      cables: cablesOf(first.cables, typeOf, catalogTypes, plan),
      pieces,
      longest: { a: longest[0], b: longest[1], legId },
      duty,
      conduit: fitConduit(diameters, conduitsOf.get(duty) ?? [], limits),
      id: deriveId("segment", kind, first.a.x, first.a.y, first.a.z, first.b.x, first.b.y, first.b.z),
    };
  });
  raw.sort(
    (p, q) =>
      levelIndex.get(p.levelId)! - levelIndex.get(q.levelId)! ||
      Number(!ATTIC_KINDS.has(p.kind)) - Number(!ATTIC_KINDS.has(q.kind)) ||
      firstVisit.get(p.root)! - firstVisit.get(q.root)! ||
      compareIds(p.id, q.id),
  );
  const numberOf = new Map(raw.map((r, i) => [r.root, i + 1]));
  const segments: Segment[] = raw.map(({ root, ...s }) => ({ ...s, number: numberOf.get(root)! }));
  const ofCable = new Map<string, number[]>();
  for (const { cable } of routed.cables) {
    const numbers: number[] = [];
    for (const k of visits.get(cable.id) ?? []) {
      const n = numberOf.get(groupOf.get(k)!)!;
      if (!numbers.includes(n)) numbers.push(n);
    }
    ofCable.set(cable.id, numbers);
  }
  return { segments, ofCable };
}

/** Where p→q crosses a polygon's edges (in plan), to whole mm. */
function edgeCrossings(p: P3, q: P3, ring: readonly { x: number; y: number }[]): P3[] {
  const out: P3[] = [];
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const den = dx * ey - dy * ex;
    if (den === 0) return;
    const t = ((a.x - p.x) * ey - (a.y - p.y) * ex) / den;
    const u = ((a.x - p.x) * dy - (a.y - p.y) * dx) / den;
    if (t <= 0 || t >= 1 || u < 0 || u > 1) return;
    const round = (n: number) => Math.round(n) + 0;
    out.push({ x: round(p.x + t * dx), y: round(p.y + t * dy), z: round(p.z + t * (q.z - p.z)) });
  });
  return out;
}

/** Whether an atom lies on a straight piece (a part of it). */
function onPiece(atom: Atom, [a, b]: readonly [P3, P3]): boolean {
  const len = dist(a, b);
  return (
    Math.abs(dist(a, atom.a) + dist(atom.a, b) - len) < 1e-6 &&
    Math.abs(dist(a, atom.b) + dist(atom.b, b) - len) < 1e-6
  );
}

/** A Segment's atoms end to end from one end (the smaller point at an open end), joined where they run straight on. */
function walk(list: readonly Atom[]): [P3, P3][] {
  const at = new Map<string, Atom[]>();
  for (const atom of list)
    for (const p of [atom.a, atom.b]) at.set(key(p), [...(at.get(key(p)) ?? []), atom]);
  const ends = [...at].filter(([, here]) => here.length === 1).map(([k]) => k);
  const startKey = (ends.length > 0 ? ends : [...at.keys()]).sort(compareIds)[0]!;
  const used = new Set<Atom>();
  const out: [P3, P3][] = [];
  let here = startKey;
  for (;;) {
    const next = (at.get(here) ?? []).find((atom) => !used.has(atom));
    if (next === undefined) break;
    used.add(next);
    const [from, to] = key(next.a) === here ? [next.a, next.b] : [next.b, next.a];
    const last = out[out.length - 1];
    if (last !== undefined && straightOn(last[0], last[1], to)) last[1] = to;
    else out.push([from, to]);
    here = key(to);
  }
  // A Segment that branches (one cable passing a point twice) keeps its other atoms as pieces of their own.
  for (const atom of list) if (!used.has(atom)) out.push([atom.a, atom.b]);
  return out;
}

/** Whether c continues a→b in the same direction. */
function straightOn(a: P3, b: P3, c: P3): boolean {
  const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const v = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
  const cross = Math.hypot(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x);
  return cross <= ON_LINE_MM * Math.hypot(u.x, u.y, u.z) && u.x * v.x + u.y * v.y + u.z * v.z > 0;
}

function placeOf(
  kind: SegmentKind,
  levelId: string,
  mid: { x: number; y: number },
  rooms: readonly Extract<Plan["spaces"][number], { kind: "room" | "attic" }>[],
  stretches: readonly RoutingStretch[],
): SegmentPlace {
  const roomAt = (levelOf: string) =>
    [...rooms]
      .filter((r) => r.levelId === levelOf && pointInRing(mid, r.polygon.outline))
      .sort((a, b) => compareIds(a.id, b.id))[0];
  if (kind === "drop" || kind === "wall-zone" || kind === "device-stub") {
    let best: { stretch: RoutingStretch; off: number } | null = null;
    for (const stretch of stretches) {
      if (stretch.levelId !== levelId) continue;
      const off = distanceToPiece(mid, stretch.a, stretch.b);
      if (off > ON_FACE_MM) continue;
      if (
        best === null ||
        off < best.off ||
        (off === best.off && compareIds(stretch.id, best.stretch.id) < 0)
      )
        best = { stretch, off };
    }
    const room = best === null ? undefined : rooms.find((r) => r.id === best.stretch.roomId);
    if (best !== null && room !== undefined)
      return { spaceId: room.id, room: room.name, side: sideOf(best.stretch, room) };
  }
  const room = roomAt(levelId);
  return room === undefined ? { spaceId: null, room: null } : { spaceId: room.id, room: room.name };
}

function distanceToPiece(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Cables per type, most first, then Sheathed before Single cores, by Cross-section and cores. */
function cablesOf(
  passes: ReadonlyMap<string, number>,
  typeOf: ReadonlyMap<string, string>,
  types: ReadonlyMap<string, Plan["catalog"]["cableTypes"][number]>,
  plan: Plan,
): SegmentCables[] {
  const counts = new Map<string, { cables: number; wires: number }>();
  for (const [id, times] of passes) {
    const typeId = typeOf.get(id)!;
    const n = counts.get(typeId) ?? { cables: 0, wires: 0 };
    n.cables += times;
    n.wires += times * wiresOf(plan, id, types.get(typeId));
    counts.set(typeId, n);
  }
  const byType = (a: string, b: string) => {
    const [p, q] = [types.get(a), types.get(b)];
    return p === undefined || q === undefined ? compareIds(a, b) : typeOrder(p, q);
  };
  return [...counts]
    .map(([typeId, n]) => ({ typeId, ...n }))
    .sort((a, b) => b.cables - a.cables || byType(a.typeId, b.typeId));
}

/** Round items a cable puts in a Conduit: one Sheathed cable, or one wire per Conductor of Single cores. */
export function wiresOf(
  plan: Plan,
  cableId: string,
  type: Plan["catalog"]["cableTypes"][number] | undefined,
): number {
  if (type?.kind !== "single-core") return 1;
  return conductorCount(plan, cableId);
}

const conductorCount = (plan: Plan, cableId: string) => conductors(plan).get(cableId)?.length ?? 1;
