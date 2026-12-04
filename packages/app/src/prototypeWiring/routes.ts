// PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn), ticket #162 "Routes in the views":
// a FAKE router. It turns the prototype topology into 3D cable paths that look like the Milestone 4
// result (attic runs that share a spine inside a Trunk area, Drops through ceiling Drill points,
// wall-zone runs, Device stubs, a Crossing through an Avoid area) so the views have something to
// draw. None of the rules of "Router rules and costs" (#158) are actually applied.
import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";
import { cableKey } from "./pins.ts";
import type { TCircuit, Topology } from "./topology.ts";

export type SegKind = "attic" | "drop" | "wall-zone" | "device-stub";
export interface P3 {
  x: number;
  y: number;
  z: number; // height above the Level's floor, mm
  /** #163: a moved Drop: this Waypoint sits at the ceiling and fixes that end's Drill point. */
  end?: "from" | "to";
}
export interface CableRun {
  id: string;
  circuitId: string;
  label: string; // "Feeder", "Hub link", "Switch cable", "Socket chain", "Light chain", "Direct"
  from: string;
  to: string;
  path: P3[];
  lengthMm: number;
  /** #163: identity across re-routes, and the cable's Waypoints (pins) in order. */
  key: string;
  waypoints: P3[];
}
/** One stretch of route between two lattice points, with the cables in it. */
export interface Stretch {
  key: string;
  a: P3;
  b: P3;
  kind: SegKind;
  cableIds: string[];
}
export interface DrillPoint {
  id: string;
  at: P3;
  through: "ceiling" | "partition" | "exterior";
  cableIds: string[];
}
export interface Crossing {
  id: string;
  at: P3;
  lengthMm: number;
  cableIds: string[];
}
export interface Area {
  id: string;
  kind: "trunk" | "avoid" | "keep-out";
  name: string;
  ring: Point[];
}
export interface RouteResult {
  cables: CableRun[];
  stretches: Stretch[];
  drills: DrillPoint[];
  crossings: Crossing[];
  areas: Area[];
  /** Room junction boxes, at the upper wall zone (where the cables meet them). */
  boxes: { id: string; at: P3; roomName: string; user: boolean; pinned: boolean }[];
  /** #163: Waypoints that sit in a Keep-out area ("Route through keep-out" Warning). */
  keepOutHits: { key: string; index: number }[];
  ceilingMm: number;
  planeMm: number;
  summary: { lengthM: number; drills: number; trunkShare: number };
}

const GRID = 100;
const q = (v: number) => Math.round(v / GRID) * GRID;
const k3 = (p: P3) => `${p.x},${p.y},${p.z}`;
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const inRect = (p: { x: number; y: number }, r: Point[]) =>
  p.x >= r[0]!.x && p.x <= r[2]!.x && p.y >= r[0]!.y && p.y <= r[2]!.y;

export interface RoutePins {
  waypoints: Record<string, P3[]>;
  boxAt: Record<string, Point>;
}
const NO_PINS: RoutePins = { waypoints: {}, boxAt: {} };

export function computeRoutes(plan: Plan, levelId: string, t: Topology, pins: RoutePins = NO_PINS): RouteResult {
  const level = plan.levels.find((l) => l.id === levelId)!;
  const ceilingMm = level.ceilingHeightMm;
  const planeMm = level.atticCablePlaneMm;
  const zoneMm = ceilingMm - 300; // upper horizontal wall zone centre line
  const pts = plan.spaces.filter((s): s is Extract<typeof s, { kind: "room" | "attic" }> => s.levelId === levelId && s.kind !== "outdoor").flatMap((s) => s.polygon.outline);
  const minX = Math.min(...pts.map((p) => p.x)),
    maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)),
    maxY = Math.max(...pts.map((p) => p.y));
  const spineY = q((minY + maxY) / 2);

  // Fake attic areas: a Trunk along the spine, an Avoid walkway across it, a Keep-out chimney.
  const midX = q(minX + (maxX - minX) * 0.62);
  const areas: Area[] = [
    { id: "trunk-1", kind: "trunk", name: "Trunk area 1", ring: rect(minX + 400, spineY - 350, maxX - 400, spineY + 350) },
    { id: "avoid-1", kind: "avoid", name: "Walkway", ring: rect(midX - 450, minY + 300, midX + 450, maxY - 300) },
    { id: "keep-1", kind: "keep-out", name: "Chimney", ring: rect(q(minX + (maxX - minX) * 0.3), q(minY + (maxY - minY) * 0.22), q(minX + (maxX - minX) * 0.3) + 700, q(minY + (maxY - minY) * 0.22) + 700) },
  ];
  const trunk = areas[0]!.ring;
  const avoid = areas[1]!.ring;

  const height = (id: string): number => {
    if (t.boxes.has(id)) return zoneMm;
    const d = plan.devices.find((x) => x.id === id);
    if (d === undefined) return zoneMm;
    if (d.mount === "ceiling") return ceilingMm;
    return d.heightMm ?? 300;
  };
  const isCeiling = (id: string) => plan.devices.find((x) => x.id === id)?.mount === "ceiling";
  const at2 = (id: string): Point => pins.boxAt[id] ?? t.boxes.get(id)?.at ?? t.devices.get(id)!.at;
  const room = (id: string) => t.boxes.get(id)?.spaceId ?? t.devices.get(id)?.spaceId;

  const cables: CableRun[] = [];
  const route = (c: TCircuit, label: string, from: string, to: string) => {
    const a = at2(from),
      b = at2(to);
    const A = { x: q(a.x), y: q(a.y) },
      B = { x: q(b.x), y: q(b.y) };
    const ha = height(from),
      hb = height(to);
    const path: P3[] = [];
    const key = cableKey({ circuitId: c.id, label, from, to });
    const wps = pins.waypoints[key] ?? [];
    const sameRoom = room(from) === room(to);
    const near = Math.hypot(a.x - b.x, a.y - b.y) < 2600;
    // #163: through the Waypoints, at their height (attic plane or wall zone), x then y to each.
    // A Waypoint with an `end` is a moved Drop: that end runs along the wall zone to it, then up.
    const startDrill = wps.find((w) => w.end === "from" && !isCeiling(from));
    const endDrill = wps.find((w) => w.end === "to" && !isCeiling(to));
    const mids = wps.filter((w) => w.end === undefined);
    const leg = (cur: { x: number; y: number }, w: { x: number; y: number }, h: number) =>
      path.push({ x: w.x, y: cur.y, z: h }, { x: w.x, y: w.y, z: h });
    const via = (h: number, from0: { x: number; y: number }, to0: { x: number; y: number }) => {
      let cur = from0;
      for (const w of [...mids, to0]) {
        leg(cur, w, h);
        cur = w;
      }
    };
    if (startDrill === undefined && endDrill === undefined && mids.length > 0 && mids[0]!.z !== planeMm) {
      path.push({ ...A, z: ha }, { ...A, z: zoneMm });
      via(zoneMm, A, B);
      path.push({ ...B, z: hb });
    } else if (wps.length > 0) {
      path.push({ ...A, z: ha });
      if (!isCeiling(from)) path.push({ ...A, z: Math.max(ha, zoneMm) });
      if (startDrill !== undefined) {
        leg(A, startDrill, zoneMm);
        path.push({ x: startDrill.x, y: startDrill.y, z: planeMm });
      } else path.push({ ...A, z: planeMm });
      const s0 = startDrill ?? A;
      const e0 = endDrill ?? B;
      via(planeMm, s0, e0);
      if (endDrill !== undefined) {
        path.push({ x: endDrill.x, y: endDrill.y, z: zoneMm });
        leg(endDrill, B, zoneMm);
      } else if (!isCeiling(to)) path.push({ ...B, z: Math.max(hb, zoneMm) });
      path.push({ ...B, z: hb });
    } else if (sameRoom && near && !isCeiling(from) && !isCeiling(to)) {
      // Wall zone: up the Device stub to the upper zone, across, down.
      path.push({ ...A, z: ha }, { ...A, z: zoneMm }, { x: B.x, y: A.y, z: zoneMm }, { ...B, z: zoneMm }, { ...B, z: hb });
    } else {
      // Up to the ceiling Drill point, across the attic (via the spine when far), down.
      path.push({ ...A, z: ha });
      if (!isCeiling(from)) path.push({ ...A, z: Math.max(ha, zoneMm) });
      path.push({ ...A, z: planeMm });
      if (Math.abs(A.y - B.y) > 2000 || Math.abs(A.x - B.x) > 3000) {
        path.push({ x: A.x, y: spineY, z: planeMm }, { x: B.x, y: spineY, z: planeMm });
      } else path.push({ x: B.x, y: A.y, z: planeMm });
      path.push({ ...B, z: planeMm });
      if (!isCeiling(to)) path.push({ ...B, z: Math.max(hb, zoneMm) });
      path.push({ ...B, z: hb });
    }
    const clean = path.filter((p, i) => i === 0 || k3(p) !== k3(path[i - 1]!));
    let len = 0;
    for (let i = 1; i < clean.length; i++)
      len += Math.abs(clean[i]!.x - clean[i - 1]!.x) + Math.abs(clean[i]!.y - clean[i - 1]!.y) + Math.abs(clean[i]!.z - clean[i - 1]!.z);
    cables.push({ id: `cable-${cables.length + 1}`, circuitId: c.id, label, from, to, path: clean, lengthMm: len, key, waypoints: wps });
  };

  for (const c of t.circuits) {
    if (t.board === null) break;
    if (c.directDeviceId !== null) route(c, "Direct", t.board.id, c.directDeviceId);
    c.hops.forEach((h, i) => route(c, i === 0 ? "Feeder" : "Hub link", i === 0 ? t.board!.id : c.hops[i - 1]!.boxId, h.boxId));
    for (const h of c.hops) {
      for (const ch of h.chains) {
        let from = h.boxId;
        for (const id of ch.deviceIds) {
          route(c, ch.kind === "socket" ? "Socket chain" : ch.kind === "light" ? "Light chain" : "Device cable", from, id);
          from = id;
        }
      }
      for (const sw of h.switchIds) route(c, "Switch cable", h.boxId, sw);
    }
  }

  // Stretches: split every leg on the 100 mm lattice so shared runs line up.
  const map = new Map<string, Stretch>();
  for (const cab of cables) {
    for (let i = 1; i < cab.path.length; i++) {
      const p = cab.path[i - 1]!,
        r = cab.path[i]!;
      const steps = Math.max(Math.abs(r.x - p.x), Math.abs(r.y - p.y), Math.abs(r.z - p.z)) / GRID;
      const n = Math.max(1, Math.round(steps));
      for (let s = 0; s < n; s++) {
        const a = { x: p.x + ((r.x - p.x) * s) / n, y: p.y + ((r.y - p.y) * s) / n, z: p.z + ((r.z - p.z) * s) / n };
        const b = { x: p.x + ((r.x - p.x) * (s + 1)) / n, y: p.y + ((r.y - p.y) * (s + 1)) / n, z: p.z + ((r.z - p.z) * (s + 1)) / n };
        const key = [k3(a), k3(b)].sort().join("|");
        const vertical = a.z !== b.z;
        const kind: SegKind = vertical
          ? Math.min(a.z, b.z) >= zoneMm - 1
            ? "drop"
            : "device-stub"
          : a.z === planeMm
            ? "attic"
            : "wall-zone";
        const st: Stretch = map.get(key) ?? { key, a, b, kind, cableIds: [] as string[] };
        if (!st.cableIds.includes(cab.id)) st.cableIds.push(cab.id);
        map.set(key, st);
      }
    }
  }
  // Merge collinear lattice stretches with the same cable set into runs.
  const raw = [...map.values()];
  const stretches = mergeRuns(raw);

  // Drill points: where a cable passes the ceiling.
  const drillMap = new Map<string, DrillPoint>();
  for (const cab of cables)
    for (let i = 1; i < cab.path.length; i++) {
      const p = cab.path[i - 1]!,
        r = cab.path[i]!;
      if (p.x === r.x && p.y === r.y && Math.min(p.z, r.z) < ceilingMm && Math.max(p.z, r.z) > ceilingMm) {
        const key = `${p.x},${p.y}`;
        const d = drillMap.get(key) ?? { id: `drill-${drillMap.size + 1}`, at: { x: p.x, y: p.y, z: ceilingMm }, through: "ceiling" as const, cableIds: [] };
        if (!d.cableIds.includes(cab.id)) d.cableIds.push(cab.id);
        drillMap.set(key, d);
      }
    }

  // Crossings: attic runs through the Avoid area, one per run of cables.
  const crossMap = new Map<string, Crossing>();
  for (const st of stretches) {
    if (st.kind !== "attic") continue;
    const mid = { x: (st.a.x + st.b.x) / 2, y: (st.a.y + st.b.y) / 2 };
    const across = st.a.y === st.b.y ? [avoid[0]!.x, avoid[2]!.x] : null;
    if (across === null || st.a.y < avoid[0]!.y || st.a.y > avoid[2]!.y) continue;
    const lo = Math.max(Math.min(st.a.x, st.b.x), across[0]!),
      hi = Math.min(Math.max(st.a.x, st.b.x), across[1]!);
    if (hi <= lo) continue;
    const key = `${st.a.y}`;
    const c = crossMap.get(key) ?? { id: `crossing-${crossMap.size + 1}`, at: { x: (lo + hi) / 2, y: st.a.y, z: planeMm }, lengthMm: hi - lo, cableIds: [] };
    for (const id of st.cableIds) if (!c.cableIds.includes(id)) c.cableIds.push(id);
    crossMap.set(key, c);
    void mid;
  }

  const atticLen = raw.filter((s) => s.kind === "attic").reduce((n, s) => n + GRID * s.cableIds.length, 0);
  const inTrunk = raw
    .filter((s) => s.kind === "attic" && inRect({ x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, trunk))
    .reduce((n, s) => n + GRID * s.cableIds.length, 0);
  return {
    cables,
    stretches,
    drills: [...drillMap.values()],
    crossings: [...crossMap.values()],
    areas,
    boxes: [...t.boxes.values()].map((b) => {
      const at = pins.boxAt[b.id] ?? b.at;
      return { id: b.id, at: { x: q(at.x), y: q(at.y), z: zoneMm }, roomName: b.roomName, user: b.user, pinned: pins.boxAt[b.id] !== undefined };
    }),
    keepOutHits: cables.flatMap((c) =>
      c.waypoints.flatMap((w, index) => (areas.some((a) => a.kind === "keep-out" && inRect(w, a.ring)) ? [{ key: c.key, index }] : [])),
    ),
    ceilingMm,
    planeMm,
    summary: {
      lengthM: cables.reduce((n, c) => n + c.lengthMm, 0) / 1000,
      drills: drillMap.size,
      trunkShare: atticLen === 0 ? 0 : inTrunk / atticLen,
    },
  };
}

function mergeRuns(raw: Stretch[]): Stretch[] {
  const sig = (s: Stretch) => `${s.kind}|${[...s.cableIds].sort().join(",")}`;
  const dir = (s: Stretch) => (s.a.x !== s.b.x ? "x" : s.a.y !== s.b.y ? "y" : "z");
  const left = new Set(raw);
  const byEnd = new Map<string, Stretch[]>();
  for (const s of raw)
    for (const p of [s.a, s.b]) {
      const l = byEnd.get(k3(p)) ?? [];
      l.push(s);
      byEnd.set(k3(p), l);
    }
  const out: Stretch[] = [];
  for (const s of raw) {
    if (!left.has(s)) continue;
    left.delete(s);
    let { a, b } = s;
    const grow = (end: P3): P3 => {
      for (;;) {
        const next = (byEnd.get(k3(end)) ?? []).find((o) => left.has(o) && sig(o) === sig(s) && dir(o) === dir(s));
        if (next === undefined) return end;
        left.delete(next);
        end = k3(next.a) === k3(end) ? next.b : next.a;
      }
    };
    b = grow(b);
    a = grow(a);
    out.push({ ...s, key: `${k3(a)}|${k3(b)}`, a, b });
  }
  return out;
}

/** Circuit colours, distinct in light and dark. */
export const CIRCUIT_COLOURS = ["#e5484d", "#3e63dd", "#30a46c", "#f76b15", "#8e4ec6", "#12a594", "#d6409f", "#ad7f58", "#0090ff", "#a18072"];
export const circuitColour = (t: Topology, circuitId: string) =>
  CIRCUIT_COLOURS[Math.max(0, t.circuits.findIndex((c) => c.id === circuitId)) % CIRCUIT_COLOURS.length]!;
