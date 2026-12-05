import { compareIds } from "../ids.ts";
import type { P2, RoutingInput, RoutingStretch, RoutingTerminal } from "./input.ts";
import type { PreviousRoutes } from "./route.ts";

/*
 * Which cables an edit re-routes (PRD #172 "Incremental re-route"), worked out from the routing
 * inputs before and after the edit, so whatever the edit was, only what the router reads counts.
 */

/** Why an edit routes every cable again. */
export type FullRouteReason = "weights" | "wall-zone-default" | "levels" | "cable-plane" | "most-cables";

export type RerouteScope =
  /** Route `affected` (sorted by id) against the others' kept Routes: `route(after, previous, affected)`. */
  | { kind: "incremental"; affected: string[] }
  /** Route every cable: `route(after)`. */
  | { kind: "full"; reason: FullRouteReason };

/** The ends' bounding box grows by this much (plan mm) before it is checked against the dirty region. */
const ENDS_MARGIN_MM = 1000;
/** A path this close to the dirty region overlaps it (rotated lattice points are rounded to whole mm). */
const TOUCH_MM = 2;

/** A plan rectangle. */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The cables an edit affects, or a full route.
 *
 * - **Full route** when the weights or the Wall-zone default change, a Level is added or removed,
 *   a cable plane height changes, or more than half the cables are affected.
 * - **Affected cable:** it is new, its ends changed (its record — ends, kind, Circuit, Waypoints —
 *   or where either end is), it has no previous Route, or its previous path, or its two ends'
 *   bounding box plus 1 m, overlaps the dirty region in plan.
 * - **Dirty region:** the old and new footprint of everything the router reads that the edit
 *   changed: Wall faces, room faces (with their Openings, Walls and Wall-zone mode), cable ends,
 *   attic areas, the building outline, Headroom. A Level whose floor or ceiling moved is dirty as a
 *   whole (all its Wall faces). A removed cable's old path is not part of it: every cable leaves
 *   the board by the same Drop, so it would affect them all, and the kept paths still fit.
 *
 * `previous` is the Routes `before` was routed into. Pure: the same inputs and previous Routes
 * give the same scope.
 */
export function rerouteScope(
  before: RoutingInput,
  after: RoutingInput,
  previous: PreviousRoutes,
): RerouteScope {
  if (!same(before.weights, after.weights)) return { kind: "full", reason: "weights" };
  if (before.wallZoneDefault !== after.wallZoneDefault) return { kind: "full", reason: "wall-zone-default" };
  const oldLevels = new Map(before.levels.map((l) => [l.id, l]));
  if (before.levels.length !== after.levels.length || after.levels.some((l) => !oldLevels.has(l.id))) {
    return { kind: "full", reason: "levels" };
  }
  if (
    after.levels.some((l) => oldLevels.get(l.id)!.planeMm !== l.planeMm) ||
    before.attic?.planeMm !== after.attic?.planeMm ||
    before.attic?.levelId !== after.attic?.levelId
  ) {
    return { kind: "full", reason: "cable-plane" };
  }

  const dirty: Box[] = [];
  const segment = (a: P2, b: P2) => dirty.push(boxOf([a, b]));

  // Wall faces; a Level whose floor or ceiling moved, all of them.
  for (const level of after.levels) {
    const old = oldLevels.get(level.id)!;
    const moved = old.floorMm !== level.floorMm || old.ceilingMm !== level.ceilingMm;
    for (const [a, b] of changedBy(old.faces, level.faces, (f) => f.id, moved)) {
      for (const f of [a, b]) if (f !== undefined) segment(f.a, f.b);
    }
  }

  // Room faces, by what they are (their ids number them along the room outline, so a new corner renumbers them).
  const stretchKey = (s: RoutingStretch) => JSON.stringify({ ...s, id: undefined });
  const oldStretches = new Map(before.stretches.map((s) => [s.id, stretchKey(s)]));
  const newStretches = new Map(after.stretches.map((s) => [s.id, stretchKey(s)]));
  const oldKeys = new Set(oldStretches.values());
  const newKeys = new Set(newStretches.values());
  for (const s of before.stretches) if (!newKeys.has(oldStretches.get(s.id)!)) segment(s.a, s.b);
  for (const s of after.stretches) if (!oldKeys.has(newStretches.get(s.id)!)) segment(s.a, s.b);

  // Cable ends.
  const terminalKey = (t: RoutingTerminal, stretches: Map<string, string>) =>
    JSON.stringify({ ...t, stretchId: t.stretchId === undefined ? undefined : stretches.get(t.stretchId) });
  const oldTerminals = new Map(before.terminals.map((t) => [t.id, t]));
  const newTerminals = new Map(after.terminals.map((t) => [t.id, t]));
  const movedEnds = new Set<string>();
  const terminalPoints = (t: RoutingTerminal) => [
    t.at,
    ...(t.through ? [t.through.inside, t.through.outside] : []),
  ];
  for (const id of new Set([...oldTerminals.keys(), ...newTerminals.keys()])) {
    const o = oldTerminals.get(id);
    const n = newTerminals.get(id);
    if (o !== undefined && n !== undefined && terminalKey(o, oldStretches) === terminalKey(n, newStretches)) {
      continue;
    }
    movedEnds.add(id);
    for (const t of [o, n]) if (t !== undefined) dirty.push(boxOf(terminalPoints(t)));
  }

  // The attic: its areas, the building outline it is clipped to, Headroom.
  const oldAttic = before.attic;
  const newAttic = after.attic;
  if (oldAttic !== null && newAttic !== null) {
    for (const [a, b] of changedBy(oldAttic.areas, newAttic.areas, (x) => x.id, false)) {
      for (const area of [a, b]) if (area !== undefined) dirty.push(boxOf(area.polygon));
    }
    const edges = (rings: P2[][]) => {
      const out = new Map<string, [P2, P2]>();
      for (const ring of rings) {
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % ring.length]!;
          const [a, b] = p.x < q.x || (p.x === q.x && p.y <= q.y) ? [p, q] : [q, p];
          out.set(`${a.x},${a.y},${b.x},${b.y}`, [a, b]);
        });
      }
      return out;
    };
    const oldEdges = edges(oldAttic.footprint);
    const newEdges = edges(newAttic.footprint);
    const outline: P2[] = [];
    for (const [k, [a, b]] of oldEdges) if (!newEdges.has(k)) outline.push(a, b);
    for (const [k, [a, b]] of newEdges) if (!oldEdges.has(k)) outline.push(a, b);
    // One box over every changed outline edge: the lattice gained or lost the strip between them.
    if (outline.length > 0) dirty.push(boxOf(outline));
    if (!same(oldAttic.headroom, newAttic.headroom)) {
      const o = oldAttic.headroom;
      const n = newAttic.headroom;
      if (
        o?.kind === "eaves" &&
        n?.kind === "eaves" &&
        o.crawlWithinMm === n.crawlWithinMm &&
        o.noAccessWithinMm === n.noAccessWithinMm
      ) {
        // Only some Eave faces changed: the bands along them.
        const key = (e: { a: P2; b: P2 }) => JSON.stringify(e);
        const oldEaves = new Set(o.eaves.map(key));
        const newEaves = new Set(n.eaves.map(key));
        for (const e of [
          ...o.eaves.filter((x) => !newEaves.has(key(x))),
          ...n.eaves.filter((x) => !oldEaves.has(key(x))),
        ]) {
          dirty.push(grow(boxOf([e.a, e.b]), n.crawlWithinMm));
        }
      } else {
        // The pitch, knee wall or roof kind changed: Headroom moved over the whole attic.
        dirty.push(boxOf([...oldAttic.footprint.flat(), ...newAttic.footprint.flat()]));
      }
    }
  }

  // The affected cables.
  const oldCables = new Map(before.cables.map((c) => [c.id, c]));
  const routeOf = new Map(previous.routes.map((r) => [r.cableId, r]));
  const segments = new Map(previous.segments.map((s) => [s.id, s]));
  const pieces = function* (cableId: string) {
    for (const id of routeOf.get(cableId)?.segmentIds ?? []) {
      const path = segments.get(id)?.path ?? [];
      for (let i = 0; i < path.length; i++) yield [path[i]!, path[i + 1] ?? path[i]!] as const;
    }
  };
  const touches = (box: Box) => dirty.some((d) => overlaps(box, d));
  const pathTouches = (cableId: string) => {
    for (const [a, b] of pieces(cableId)) if (dirty.some((d) => segmentInBox(a, b, d))) return true;
    return false;
  };
  const affected: string[] = [];
  for (const cable of after.cables) {
    const old = oldCables.get(cable.id);
    const from = newTerminals.get(cable.from);
    const to = newTerminals.get(cable.to);
    const hit =
      old === undefined ||
      !same(old, cable) ||
      movedEnds.has(cable.from) ||
      movedEnds.has(cable.to) ||
      !routeOf.has(cable.id) ||
      from === undefined ||
      to === undefined ||
      (dirty.length > 0 && (touches(grow(boxOf([from.at, to.at]), ENDS_MARGIN_MM)) || pathTouches(cable.id)));
    if (hit) affected.push(cable.id);
  }
  if (affected.length * 2 > after.cables.length) return { kind: "full", reason: "most-cables" };
  return { kind: "incremental", affected: affected.sort(compareIds) };
}

/** Pairs [old, new] by key that differ (a missing side is undefined); every pair when `all`. */
function changedBy<T>(olds: readonly T[], news: readonly T[], key: (t: T) => string, all: boolean) {
  const o = new Map(olds.map((t) => [key(t), t]));
  const n = new Map(news.map((t) => [key(t), t]));
  const out: [T | undefined, T | undefined][] = [];
  for (const k of new Set([...o.keys(), ...n.keys()])) {
    const a = o.get(k);
    const b = n.get(k);
    if (all || a === undefined || b === undefined || !same(a, b)) out.push([a, b]);
  }
  return out;
}

function boxOf(points: readonly P2[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

const grow = (b: Box, d: number): Box => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });

const overlaps = (a: Box, b: Box) =>
  a.x0 <= b.x1 + TOUCH_MM && b.x0 <= a.x1 + TOUCH_MM && a.y0 <= b.y1 + TOUCH_MM && b.y0 <= a.y1 + TOUCH_MM;

/** Whether the plan segment a→b passes through the box (its border, within TOUCH_MM, included): Liang–Barsky clipping. */
function segmentInBox(a: P2, b: P2, box: Box): boolean {
  const g = grow(box, TOUCH_MM);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, a.x - g.x0) && clip(dx, g.x1 - a.x) && clip(-dy, a.y - g.y0) && clip(dy, g.y1 - a.y);
}

/** Deep equality of plain JSON values. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
