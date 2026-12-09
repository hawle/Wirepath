// PROTOTYPE (throwaway, branch prototype/bom-view, ticket #234): a fake BOM so the three BOM
// layouts have real-looking numbers from the open house. It follows #228 / #230 / #238 / #239 /
// #231 roughly: cable types are guessed from the cable kind, Segments are worked out from the saved
// route paths (atoms of path shared by the same cables), conduit is sized by docs/reference/
// conduit-fill.md, Joints are counted from cable ends. Nothing here is the real engine.
import type { Plan, RoutingResult } from "@wirepath/engine";
import { create } from "zustand";
import { circuitColors } from "../circuits/colors.ts";
import { endName } from "../routing/routePick.ts";
import { fmtMcb, METERS, protection, protoStore } from "../prototypeProtection/model.ts";

/* ---------- Variant and view state ---------- */

export type BomVariant = "A" | "B" | "C";
export const BOM_VARIANTS: readonly { key: BomVariant; name: string }[] = [
  { key: "A", name: "BOM tab · one page" },
  { key: "B", name: "BOM tab · plan + lists" },
  { key: "C", name: "BOM panel over the Plan" },
];
export type JointsView = "total" | "box" | "circuit";

const param = (k: string) => new URLSearchParams(location.search).get(k);
const setParam = (key: string, value: string) => {
  const url = new URL(location.href);
  url.searchParams.set(key, value);
  history.replaceState(null, "", url);
};

interface BomUi {
  variant: BomVariant;
  joints: JointsView;
  /** The picked Segment (by number key "S4"). */
  segment: string | null;
  hoverSegment: string | null;
  /** Variant C: the panel over the Plan is open. */
  panelOpen: boolean;
  csvOpen: boolean;
  printOpen: boolean;
  /** Came to the Plan from a BOM row: the "Back to BOM" pill shows. */
  fromBom: string | null;
  setVariant(v: BomVariant): void;
  setJoints(j: JointsView): void;
  setSegment(id: string | null): void;
  setHoverSegment(id: string | null): void;
  setPanelOpen(open: boolean): void;
  setCsvOpen(open: boolean): void;
  setPrintOpen(open: boolean): void;
  setFromBom(id: string | null): void;
}

export const bomStore = create<BomUi>((set) => ({
  variant: (["A", "B", "C"] as const).find((v) => v === param("bom")) ?? "A",
  joints: (["total", "box", "circuit"] as const).find((v) => v === param("joints")) ?? "total",
  segment: null,
  hoverSegment: null,
  panelOpen: param("bom") === "C",
  csvOpen: false,
  printOpen: false,
  fromBom: null,
  setVariant(variant) {
    setParam("bom", variant);
    set({ variant });
  },
  setJoints(joints) {
    setParam("joints", joints);
    set({ joints });
  },
  setSegment: (segment) => set({ segment }),
  setHoverSegment: (hoverSegment) => set({ hoverSegment }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setCsvOpen: (csvOpen) => set({ csvOpen }),
  setPrintOpen: (printOpen) => set({ printOpen }),
  setFromBom: (fromBom) => set({ fromBom }),
}));

/* ---------- Settings (Project settings → BOM, #230) ---------- */

export const BOM_SETTINGS = {
  boxSlackM: 0.2,
  boardSlackM: 1,
  cableWastePct: 10,
  conduitWastePct: 10,
  fill: [53, 31, 40] as const,
  ringM: 100,
};

/* ---------- Catalog (#238, #239) ---------- */

export interface CableType {
  id: string;
  name: string;
  short: string;
  cores: number;
  mm2: number;
  /** Outer diameter, mm (Prysmian HU). */
  d: number;
}
const T = (cores: number, mm2: number, d: number): CableType => ({
  id: `mbcu-${cores}x${mm2}`,
  name: `MBCu (NYM-J) ${cores}×${mm2}`,
  short: `${cores}×${mm2}`,
  cores,
  mm2,
  d,
});
export const CABLE_TYPES: readonly CableType[] = [
  T(3, 1.5, 8.5),
  T(5, 1.5, 9.9),
  T(7, 1.5, 11.6),
  T(3, 2.5, 9.7),
  T(5, 2.5, 11.4),
  T(7, 2.5, 13.9),
  T(3, 4, 11.8),
  T(5, 4, 14.3),
];
const WIRE_D: Record<number, number> = { 1.5: 2.8, 2.5: 3.4, 4: 4.0 };

export type Grade = "MÜ I" | "MÜ II";
/** [nominal, inner Ø] per grade; sticks are 3 m. */
const CONDUITS: Record<Grade, readonly [number, number][]> = {
  "MÜ I": [
    [16, 13.0],
    [20, 16.8],
    [25, 21.4],
    [32, 27.8],
    [40, 35.4],
    [50, 44.3],
  ],
  "MÜ II": [
    [16, 13.7],
    [20, 17.4],
    [25, 22.1],
    [32, 28.6],
    [40, 35.8],
    [50, 45.1],
  ],
};
const STICK_M = 3;

/* ---------- Output ---------- */

export interface Core {
  role: string;
  colour: string;
  /** CSS colour for the dot. */
  css: string;
}

export interface Piece {
  cableId: string;
  circuitId: string;
  circuitLabel: string;
  color: string;
  kind: string;
  from: string;
  to: string;
  typeId: string;
  typeName: string;
  single: boolean;
  routedM: number;
  slackM: number;
  wasteM: number;
  pieceM: number;
  cores: readonly Core[];
  /** Segment numbers this piece runs through, in order. */
  segments: readonly string[];
}

export interface CableTotal {
  type: CableType;
  pieces: Piece[];
  metres: number;
  buy: string;
}

export interface WireTotal {
  mm2: number;
  colour: string;
  css: string;
  metres: number;
  pieces: number;
  buy: string;
}

export interface Conduit {
  grade: Grade;
  count: number;
  nominal: number;
  inner: number;
  fillPct: number;
  limitPct: number;
  areaMm2: number;
  conduitAreaMm2: number;
}

export type SegKind = Plan["segments"][number]["kind"];
type P3 = { x: number; y: number; z: number };

export interface BomSegment {
  /** "S4" */
  no: string;
  index: number;
  kind: SegKind;
  levelId: string;
  place: string;
  lengthM: number;
  cableIds: string[];
  cableList: string;
  conduit: Conduit;
  /** The atoms, as plan polylines (for the plan highlight). */
  edges: [P3, P3][];
  /** Longest straight piece (the real route pick's a / b). */
  a: P3;
  b: P3;
  mid: P3;
  routeSegmentId: string;
}

export interface ConduitTotal {
  grade: Grade;
  nominal: number;
  metres: number;
  sticks: number;
  segments: number;
}

export interface PartRow {
  item: string;
  spec?: string;
  qty: number;
  unit?: string;
  note?: string;
}
export interface PartGroup {
  title: string;
  rows: PartRow[];
}

export interface JointRow {
  locId: string;
  locName: string;
  locKind: "Room junction box" | "Device box";
  circuitId: string;
  circuitLabel: string;
  color: string;
  role: string;
  conductors: number;
  connector: string;
  wago: { 2: number; 3: number; 5: number };
  jumpers: number;
}

export interface NoRoute {
  cableId: string;
  circuitLabel: string;
  color: string;
  from: string;
  to: string;
  deviceId: string | null;
}

export interface Bom {
  pieces: Piece[];
  cables: CableTotal[];
  wires: WireTotal[];
  segments: BomSegment[];
  segmentByNo: Map<string, BomSegment>;
  conduits: ConduitTotal[];
  parts: PartGroup[];
  joints: JointRow[];
  wagoTotals: { 2: number; 3: number; 5: number; jumpers: number };
  drills: PartRow[];
  noRoute: NoRoute[];
  totals: { cableM: number; conduitM: number; boxes: number; wagos: number; drills: number; segments: number };
}

/* ---------- Helpers ---------- */

const round1 = (m: number) => Math.round(m * 10) / 10;
const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const key = (p: P3) => `${p.x},${p.y},${p.z}`;
const edgeKey = (a: P3, b: P3) => {
  const ka = key(a);
  const kb = key(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
};

export function buyText(m: number, ringM = BOM_SETTINGS.ringM): string {
  const rings = Math.floor(m / ringM);
  const cut = m - rings * ringM;
  if (rings === 0) return `${cut} m cut`;
  return cut === 0 ? `${rings} × ${ringM} m ring` : `${rings} × ${ringM} m ring + ${cut} m cut`;
}

const COL = {
  brown: "#7b4a2a",
  blue: "#2563eb",
  "green-yellow": "linear-gradient(90deg,#16a34a 50%,#eab308 50%)",
  black: "#111827",
  grey: "#9ca3af",
} as const;
const core = (role: string, colour: keyof typeof COL): Core => ({ role, colour, css: COL[colour] });

/** The fake cable type for a cable (#228 by kind): switch cables 5×1.5, else the placeholder's size. */
function typeFor(plan: Plan, cable: Plan["cables"][number]): CableType {
  const m = /(\d)x([\d.]+)/.exec(cable.type);
  const cores = m ? Number(m[1]) : 3;
  const mm2 = m ? Number(m[2]) : 1.5;
  if (cable.kind === "switch-cable") return CABLE_TYPES.find((t) => t.cores === 5 && t.mm2 === 1.5)!;
  void plan;
  return CABLE_TYPES.find((t) => t.cores === (cores >= 5 ? 5 : 3) && t.mm2 === mm2) ?? CABLE_TYPES[0]!;
}

function coresFor(cable: Plan["cables"][number], type: CableType, single: boolean): Core[] {
  if (cable.kind === "switch-cable")
    return single
      ? [core("L", "brown"), core("Ls", "black"), core("N", "blue"), core("PE", "green-yellow")]
      : [core("L", "brown"), core("Ls", "black"), core("N", "blue"), core("PE", "green-yellow"), core("Spare", "grey")];
  if (type.cores === 5)
    return [core("L1", "brown"), core("L2", "black"), core("L3", "grey"), core("N", "blue"), core("PE", "green-yellow")];
  return [core("L", "brown"), core("N", "blue"), core("PE", "green-yellow")];
}

function conduitFor(diameters: readonly number[], grade: Grade): Conduit {
  const area = (d: number) => (Math.PI * d * d) / 4;
  const limitOf = (n: number) => (n === 1 ? BOM_SETTINGS.fill[0] : n === 2 ? BOM_SETTINGS.fill[1] : BOM_SETTINGS.fill[2]);
  const sizes = CONDUITS[grade];
  for (let count = 1; count <= 8; count++) {
    // Largest first into the emptiest conduit.
    const groups: number[][] = Array.from({ length: count }, () => []);
    for (const d of [...diameters].sort((x, y) => y - x)) {
      groups.sort((g, h) => g.reduce((s, x) => s + area(x), 0) - h.reduce((s, x) => s + area(x), 0));
      groups[0]!.push(d);
    }
    for (const [nominal, inner] of sizes) {
      const a = area(inner);
      const fits = groups.every((g) => g.reduce((s, x) => s + area(x), 0) <= (a * limitOf(g.length)) / 100);
      if (!fits) continue;
      const worst = groups.reduce((w, g) => {
        const fill = (g.reduce((s, x) => s + area(x), 0) / a) * 100;
        return fill > w.fill ? { fill, g } : w;
      }, { fill: 0, g: groups[0]! });
      return {
        grade,
        count,
        nominal,
        inner,
        fillPct: worst.fill,
        limitPct: limitOf(worst.g.length),
        areaMm2: diameters.reduce((s, x) => s + area(x), 0),
        conduitAreaMm2: a,
      };
    }
  }
  const [nominal, inner] = sizes[sizes.length - 1]!;
  return { grade, count: 9, nominal, inner, fillPct: 99, limitPct: 40, areaMm2: 0, conduitAreaMm2: area(inner) };
}

export const conduitText = (c: Conduit) =>
  `${c.count > 1 ? `${c.count} × ` : ""}Ø ${c.nominal}`;

function pointInPolygon(p: { x: number; y: number }, poly: readonly { x: number; y: number }[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function roomAt(plan: Plan, levelId: string, p: P3): string | null {
  const rooms = plan.spaces.filter((s) => s.levelId === levelId && s.kind === "room");
  for (const [dx, dy] of [
    [0, 0],
    [200, 0],
    [-200, 0],
    [0, 200],
    [0, -200],
    [300, 300],
    [-300, -300],
    [300, -300],
    [-300, 300],
  ] as const) {
    const q = { x: p.x + dx, y: p.y + dy };
    const hit = rooms.find((r) => r.kind !== "outdoor" && pointInPolygon(q, r.polygon.outline));
    if (hit) return hit.name;
  }
  return null;
}

const levelOf = (plan: Plan, z: number) => {
  const sorted = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
  let out = sorted[0]!;
  for (const l of sorted) if (l.elevationMm <= z + 1) out = l;
  return out;
};

/* ---------- The fake BOM ---------- */

let cache: { plan: Plan; result: RoutingResult | null; po: unknown; rcbo: boolean; out: Bom } | null = null;

export function computeBom(plan: Plan, result: RoutingResult | null): Bom {
  const ps = protoStore.getState();
  if (cache && cache.plan === plan && cache.result === result && cache.po === ps.o && cache.rcbo === ps.rcbo)
    return cache.out;
  const colors = circuitColors(plan);
  const circuitById = new Map(plan.circuits.map((c) => [c.id, c]));
  const deviceById = new Map(plan.devices.map((d) => [d.id, d]));
  const typeOfDevice = (id: string) => plan.catalog.deviceTypes.find((t) => t.id === deviceById.get(id)?.type);
  const board = plan.devices.find((d) => typeOfDevice(d.id)?.kind === "board");
  const routeOf = new Map(plan.routes.map((r) => [r.cableId, r]));
  const cableOfRoute = new Map(plan.routes.map((r) => [r.id, r.cableId]));
  const segsByRoute = new Map<string, Plan["segments"]>();
  for (const s of plan.segments) segsByRoute.set(s.routeId, [...(segsByRoute.get(s.routeId) ?? []), s]);

  // One cable (the first switch cable) is switched to single cores by the user (locked).
  const singleId = [...plan.cables].filter((c) => c.kind === "switch-cable").sort((a, b) => (a.id < b.id ? -1 : 1))[0]?.id;

  /* Segments: split every path edge at every path point on it, so shared stretches line up. */
  const allPts = new Map<string, P3>();
  for (const s of plan.segments) for (const p of s.path) allPts.set(key(p), p);
  const pts = [...allPts.values()];
  interface Atom {
    a: P3;
    b: P3;
    kind: SegKind;
    cables: Set<string>;
    routeSegmentId: string;
  }
  const atoms = new Map<string, Atom>();
  const atomsOfCable = new Map<string, string[]>();
  for (const s of plan.segments) {
    const cableId = cableOfRoute.get(s.routeId);
    if (cableId === undefined) continue;
    for (let i = 1; i < s.path.length; i++) {
      const p = s.path[i - 1]!;
      const q = s.path[i]!;
      const d = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
      const len2 = d.x * d.x + d.y * d.y + d.z * d.z;
      if (len2 === 0) continue;
      const inner: [number, P3][] = [];
      const lo = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), z: Math.min(p.z, q.z) };
      const hi = { x: Math.max(p.x, q.x), y: Math.max(p.y, q.y), z: Math.max(p.z, q.z) };
      for (const r of pts) {
        if (r.x < lo.x || r.x > hi.x || r.y < lo.y || r.y > hi.y || r.z < lo.z || r.z > hi.z) continue;
        const v = { x: r.x - p.x, y: r.y - p.y, z: r.z - p.z };
        const cx = d.y * v.z - d.z * v.y;
        const cy = d.z * v.x - d.x * v.z;
        const cz = d.x * v.y - d.y * v.x;
        if (cx * cx + cy * cy + cz * cz > len2 * 4) continue; // farther than 2 mm from the line
        const t = (v.x * d.x + v.y * d.y + v.z * d.z) / len2;
        if (t > 1e-6 && t < 1 - 1e-6) inner.push([t, r]);
      }
      inner.sort((x, y) => x[0] - y[0]);
      const chain = [p, ...inner.map((x) => x[1]), q];
      for (let j = 1; j < chain.length; j++) {
        const a = chain[j - 1]!;
        const b = chain[j]!;
        const k = edgeKey(a, b);
        let atom = atoms.get(k);
        if (atom === undefined) {
          atom = { a, b, kind: s.kind, cables: new Set(), routeSegmentId: s.id };
          atoms.set(k, atom);
        }
        atom.cables.add(cableId);
        const list = atomsOfCable.get(cableId) ?? [];
        list.push(k);
        atomsOfCable.set(cableId, list);
      }
    }
  }
  // Union atoms that meet at a point and carry the same cable set (and kind).
  const groupKey = (a: Atom) => `${a.kind}|${[...a.cables].sort().join(",")}`;
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  for (const k of atoms.keys()) parent.set(k, k);
  const atNode = new Map<string, string[]>();
  for (const [k, a] of atoms) {
    for (const p of [a.a, a.b]) atNode.set(key(p), [...(atNode.get(key(p)) ?? []), k]);
  }
  for (const list of atNode.values()) {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const x = atoms.get(list[i]!)!;
        const y = atoms.get(list[j]!)!;
        if (groupKey(x) === groupKey(y)) parent.set(find(list[i]!), find(list[j]!));
      }
  }
  const comps = new Map<string, string[]>();
  for (const k of atoms.keys()) comps.set(find(k), [...(comps.get(find(k)) ?? []), k]);

  // Board point: where the first feeder's route starts.
  const feeder = plan.cables.find((c) => c.from === board?.id && routeOf.has(c.id));
  const firstSeg = feeder ? segsByRoute.get(routeOf.get(feeder.id)!.id)?.[0] : undefined;
  const boardPt: P3 = firstSeg?.path[0] ?? { x: 0, y: 0, z: 0 };

  const typeOfCable = new Map(plan.cables.map((c) => [c.id, typeFor(plan, c)]));
  const cableById = new Map(plan.cables.map((c) => [c.id, c]));
  const listText = (ids: readonly string[]) => {
    const counts = new Map<string, number>();
    for (const id of ids) {
      const label = id === singleId ? "MCu 4 × 1.5" : typeOfCable.get(id)!.short;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .map(([l, n]) => (l.startsWith("MCu") ? l : `${n} × ${l}`))
      .join(" + ");
  };

  const raw = [...comps.values()].map((ks) => {
    const list = ks.map((k) => atoms.get(k)!);
    const first = list[0]!;
    const cableIds = [...first.cables].sort();
    const lengthMm = list.reduce((s, a) => s + dist(a.a, a.b), 0);
    // Longest straight piece: merge collinear atoms greedily by direction.
    const longest = list.reduce((m, a) => (dist(a.a, a.b) > dist(m.a, m.b) ? a : m), first);
    const minZ = Math.min(...list.flatMap((a) => [a.a.z, a.b.z]));
    const level = levelOf(plan, minZ);
    const mid = { x: (longest.a.x + longest.b.x) / 2, y: (longest.a.y + longest.b.y) / 2, z: (longest.a.z + longest.b.z) / 2 };
    const near = Math.min(...list.flatMap((a) => [dist(a.a, boardPt), dist(a.b, boardPt)]));
    const diameters = cableIds.flatMap((id) =>
      id === singleId ? [WIRE_D[1.5]!, WIRE_D[1.5]!, WIRE_D[1.5]!, WIRE_D[1.5]!] : [typeOfCable.get(id)!.d],
    );
    const grade: Grade = first.kind === "attic" ? "MÜ I" : "MÜ II";
    const room = roomAt(plan, level.id, mid) ?? "the house";
    const oneCable = cableIds.length === 1 ? cableById.get(cableIds[0]!) : undefined;
    const place =
      first.kind === "attic"
        ? `Attic above ${room}`
        : first.kind === "drop"
          ? `Drop into ${room}`
          : first.kind === "wall-zone"
            ? `Wall zone, ${room}`
            : oneCable && deviceById.has(oneCable.to)
              ? `Stub to ${endName(plan, oneCable.to)}`
              : `Device stub, ${room}`;
    return {
      kind: first.kind,
      levelId: level.id,
      place,
      lengthM: lengthMm / 1000,
      cableIds,
      cableList: listText(cableIds),
      conduit: conduitFor(diameters, grade),
      edges: list.map((a) => [a.a, a.b] as [P3, P3]),
      a: longest.a,
      b: longest.b,
      mid,
      routeSegmentId: longest.routeSegmentId,
      near,
      keys: ks,
    };
  });
  raw.sort(
    (x, y) =>
      x.levelId.localeCompare(y.levelId) ||
      Number(y.kind === "attic") - Number(x.kind === "attic") ||
      x.near - y.near ||
      (x.keys[0]! < y.keys[0]! ? -1 : 1),
  );
  const segNoOfAtom = new Map<string, string>();
  const segments: BomSegment[] = raw.map((r, i) => {
    const no = `S${i + 1}`;
    for (const k of r.keys) segNoOfAtom.set(k, no);
    return {
      no,
      index: i + 1,
      kind: r.kind,
      levelId: r.levelId,
      place: r.place,
      lengthM: r.lengthM,
      cableIds: r.cableIds,
      cableList: r.cableList,
      conduit: r.conduit,
      edges: r.edges,
      a: r.a,
      b: r.b,
      mid: r.mid,
      routeSegmentId: r.routeSegmentId,
    };
  });

  /* Cable pieces. */
  const lengthOf = (cableId: string) => {
    const r = routeOf.get(cableId);
    if (r === undefined) return null;
    let mm = 0;
    for (const s of segsByRoute.get(r.id) ?? [])
      for (let i = 1; i < s.path.length; i++) mm += dist(s.path[i - 1]!, s.path[i]!);
    return mm / 1000;
  };
  const pieces: Piece[] = [];
  const noRoute: NoRoute[] = [];
  for (const c of [...plan.cables].sort((a, b) => {
    const ca = circuitById.get(a.circuitId)?.label ?? "";
    const cb = circuitById.get(b.circuitId)?.label ?? "";
    return ca.localeCompare(cb, undefined, { numeric: true }) || (a.id < b.id ? -1 : 1);
  })) {
    const circuitLabel = circuitById.get(c.circuitId)?.label ?? "?";
    const routed = lengthOf(c.id);
    if (routed === null || routed === 0) {
      noRoute.push({
        cableId: c.id,
        circuitLabel,
        color: colors.get(c.circuitId) ?? "#888",
        from: endName(plan, c.from),
        to: endName(plan, c.to),
        deviceId: deviceById.has(c.to) ? c.to : deviceById.has(c.from) ? c.from : null,
      });
      continue;
    }
    const type = typeOfCable.get(c.id)!;
    const single = c.id === singleId;
    const endSlack = (id: string) => (id === board?.id ? BOM_SETTINGS.boardSlackM : BOM_SETTINGS.boxSlackM);
    const slackM = endSlack(c.from) + endSlack(c.to);
    const wasteM = ((routed + slackM) * BOM_SETTINGS.cableWastePct) / 100;
    const segs: string[] = [];
    for (const k of atomsOfCable.get(c.id) ?? []) {
      const no = segNoOfAtom.get(k);
      if (no !== undefined && segs[segs.length - 1] !== no) segs.push(no);
    }
    pieces.push({
      cableId: c.id,
      circuitId: c.circuitId,
      circuitLabel,
      color: colors.get(c.circuitId) ?? "#888",
      kind: c.kind,
      from: endName(plan, c.from),
      to: endName(plan, c.to),
      typeId: single ? "mcu-1.5" : type.id,
      typeName: single ? "MCu (H07V-U) 1.5, single cores" : type.name,
      single,
      routedM: routed,
      slackM,
      wasteM,
      pieceM: round1(routed + slackM + wasteM),
      cores: coresFor(c, type, single),
      segments: [...new Set(segs)],
    });
  }
  const cables: CableTotal[] = CABLE_TYPES.map((type) => {
    const ps = pieces.filter((p) => !p.single && p.typeId === type.id);
    const metres = Math.ceil(ps.reduce((s, p) => s + p.pieceM, 0));
    return { type, pieces: ps, metres, buy: buyText(metres) };
  }).filter((c) => c.pieces.length > 0);
  const wireMap = new Map<string, WireTotal>();
  for (const p of pieces.filter((x) => x.single))
    for (const k of p.cores) {
      const id = `1.5|${k.colour}`;
      const w = wireMap.get(id) ?? { mm2: 1.5, colour: k.colour, css: k.css, metres: 0, pieces: 0, buy: "" };
      w.metres += p.pieceM;
      w.pieces += 1;
      wireMap.set(id, w);
    }
  const wires = [...wireMap.values()].map((w) => {
    const metres = Math.ceil(w.metres);
    return { ...w, metres, buy: buyText(metres) };
  });

  /* Conduit totals. */
  const conduitMap = new Map<string, ConduitTotal>();
  for (const s of segments) {
    const id = `${s.conduit.grade}|${s.conduit.nominal}`;
    const c = conduitMap.get(id) ?? { grade: s.conduit.grade, nominal: s.conduit.nominal, metres: 0, sticks: 0, segments: 0 };
    c.metres += s.lengthM * s.conduit.count;
    c.segments += 1;
    conduitMap.set(id, c);
  }
  const conduits = [...conduitMap.values()]
    .map((c) => {
      const metres = Math.ceil(c.metres * (1 + BOM_SETTINGS.conduitWastePct / 100));
      return { ...c, metres, sticks: Math.ceil(metres / STICK_M) };
    })
    .sort((a, b) => a.nominal - b.nominal || a.grade.localeCompare(b.grade));

  /* Joints: one per Circuit per role where 2 or more conductors meet (#228). */
  const loc = new Map<string, Map<string, Plan["cables"]>>();
  for (const c of plan.cables)
    for (const end of [c.from, c.to]) {
      if (end === board?.id) continue;
      const m = loc.get(end) ?? new Map();
      m.set(c.circuitId, [...(m.get(c.circuitId) ?? []), c]);
      loc.set(end, m);
    }
  const joints: JointRow[] = [];
  const connector = (n: number) => {
    if (n <= 2) return { text: "Wago 2", wago: { 2: 1, 3: 0, 5: 0 }, jumpers: 0 };
    if (n === 3) return { text: "Wago 3", wago: { 2: 0, 3: 1, 5: 0 }, jumpers: 0 };
    if (n <= 5) return { text: "Wago 5", wago: { 2: 0, 3: 0, 5: 1 }, jumpers: 0 };
    return { text: "2 × Wago 5 + jumper", wago: { 2: 0, 3: 0, 5: 2 }, jumpers: 1 };
  };
  const boxIds = new Set(plan.boxes.map((b) => b.id));
  for (const [locId, byCircuit] of [...loc].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const isBox = boxIds.has(locId);
    for (const [circuitId, cs] of byCircuit) {
      const n = cs.length;
      const conductors = isBox ? n : n >= 2 ? n + 1 : 0;
      if (conductors < 2) continue;
      const roles: [string, number][] = [
        ["N", conductors],
        ["PE", conductors],
        ["L", conductors],
      ];
      if (cs.some((c) => c.kind === "switch-cable") && n >= 2) roles.push(["Ls", n - 1 + (isBox ? 0 : 1)]);
      for (const [role, k] of roles) {
        if (k < 2) continue;
        const conn = connector(k);
        joints.push({
          locId,
          locName: (() => {
            const box = plan.boxes.find((b) => b.id === locId);
            return endName(plan, locId) + (box?.crossSectionMm2 !== undefined ? ` (${box.crossSectionMm2} mm²)` : "");
          })(),
          locKind: isBox ? "Room junction box" : "Device box",
          circuitId,
          circuitLabel: circuitById.get(circuitId)?.label ?? "?",
          color: colors.get(circuitId) ?? "#888",
          role,
          conductors: k,
          connector: conn.text,
          wago: conn.wago,
          jumpers: conn.jumpers,
        });
      }
    }
  }
  const wagoTotals = joints.reduce(
    (t, j) => ({ 2: t[2] + j.wago[2], 3: t[3] + j.wago[3], 5: t[5] + j.wago[5], jumpers: t.jumpers + j.jumpers }),
    { 2: 0, 3: 0, 5: 0, jumpers: 0 },
  );

  /* Parts. */
  const devicesOf = (kind: string) => plan.devices.filter((d) => typeOfDevice(d.id)?.kind === kind);
  const gangsOf = (d: Plan["devices"][number]) => d.gangs ?? typeOfDevice(d.id)?.gangs ?? 1;
  const cablesAt = (id: string) => plan.cables.filter((c) => c.from === id || c.to === id).length;
  const sockets = devicesOf("socket");
  const appSockets = devicesOf("appliance").filter((d) => typeOfDevice(d.id)?.ending === "socket");
  const hardwired = devicesOf("appliance").filter((d) => typeOfDevice(d.id)?.ending === "hardwired");
  const switches = devicesOf("switch");
  const lights = devicesOf("light");
  const boxDevices = [...sockets, ...appSockets, ...switches, ...lights.filter((d) => d.mount !== "ceiling")];
  const deep = boxDevices.filter((d) => cablesAt(d.id) >= 3).length;
  const deviceBoxes = boxDevices.reduce((s, d) => s + (typeOfDevice(d.id)?.kind === "socket" ? gangsOf(d) : 1), 0) - deep;
  const rjb = plan.boxes.filter((b) => b.type === "room-junction").length;
  const byGang = new Map<number, number>();
  for (const d of [...sockets, ...appSockets]) byGang.set(gangsOf(d), (byGang.get(gangsOf(d)) ?? 0) + 1);
  const twoWay = new Set(
    plan.switchedOutputs
      .filter((o) => o.mode === "travelers" && new Set(o.switches.map((s) => s.deviceId)).size >= 2)
      .flatMap((o) => o.switches.map((s) => s.deviceId)),
  );
  const push = new Set(
    plan.switchedOutputs.filter((o) => o.mode === "impulse-relay").flatMap((o) => o.switches.map((s) => s.deviceId)),
  );
  const switchKinds = new Map<string, number>();
  for (const d of switches) {
    const k = push.has(d.id)
      ? "Pushbutton"
      : twoWay.has(d.id)
        ? "Two-way switch"
        : gangsOf(d) >= 2
          ? "2-gang switch"
          : "1-gang switch";
    switchKinds.set(k, (switchKinds.get(k) ?? 0) + 1);
  }
  const ceilingLights = lights.filter((d) => d.mount === "ceiling").length;
  const wallLights = lights.length - ceilingLights;

  const p = protection(plan, ps);
  const protectionGroups: PartGroup[] = METERS.filter((m) => p.circuits.some((c) => c.meterId === m.id)).map((m) => {
    const on = p.circuits.filter((c) => c.meterId === m.id);
    const rows: PartRow[] = [
      { item: "Main switch", spec: m.phases === 3 ? "40 A 3P+N" : "40 A 1P+N", qty: 1 },
      { item: "Surge protection (SPD)", spec: m.phases === 3 ? "Type 1+2, 3P+N" : "Type 1+2, 1P+N", qty: 1 },
    ];
    const rcds = new Map<string, number>();
    for (const r of p.rcds.filter((x) => x.meterId === m.id)) {
      const spec = `${r.ratingA} A 30 mA type A ${r.poles === 4 ? "4P" : "2P"}`;
      rcds.set(spec, (rcds.get(spec) ?? 0) + 1);
    }
    for (const [spec, qty] of rcds) rows.push({ item: "RCD", spec, qty });
    const mcbs = new Map<string, number>();
    const rcbos = new Map<string, number>();
    for (const c of on) {
      const spec = fmtMcb(c.mcb);
      if (c.rcdId === null) rcbos.set(`${spec} 30 mA type A`, (rcbos.get(`${spec} 30 mA type A`) ?? 0) + 1);
      else mcbs.set(spec, (mcbs.get(spec) ?? 0) + 1);
    }
    for (const [spec, qty] of [...mcbs].sort()) rows.push({ item: "MCB", spec, qty });
    for (const [spec, qty] of [...rcbos].sort()) rows.push({ item: "RCBO", spec, qty });
    return { title: `Protection · ${m.name}`, rows };
  });
  const impulse = plan.switchedOutputs.filter((o) => o.mode === "impulse-relay").length;
  if (impulse > 0) protectionGroups[0]?.rows.push({ item: "Impulse relay", spec: "16 A", qty: impulse });

  /* Drill points (#230): per kind with drill Ø = conduit outer Ø + 10 mm. */
  const drillMap = new Map<string, number>();
  for (const dp of result?.drillPoints ?? []) {
    const ds = dp.cableIds.map((id) => typeOfCable.get(id)?.d ?? 9);
    const grade: Grade = dp.kind === "ceiling" ? "MÜ I" : "MÜ II";
    const c = conduitFor(ds, grade);
    const wall = plan.walls.find((w) => w.id === dp.surfaceId);
    const kind = dp.kind === "ceiling" ? "Ceiling" : wall && wall.faceIds.length === 1 ? "Exterior wall" : "Partition wall";
    const k = `${kind}|${c.count * 0 + c.nominal + 10}${c.count > 1 ? `|${c.count}` : ""}`;
    drillMap.set(k, (drillMap.get(k) ?? 0) + (c.count > 1 ? c.count : 1));
  }
  const drills: PartRow[] = [...drillMap]
    .map(([k, qty]) => {
      const [kind, d] = k.split("|");
      return { item: kind!, spec: `Ø ${d} drill`, qty };
    })
    .sort((a, b) => a.item.localeCompare(b.item) || a.spec.localeCompare(b.spec, undefined, { numeric: true }));

  const parts: PartGroup[] = [
    {
      title: "Boxes",
      rows: [
        { item: "Device box", spec: "Ø 60, coupled", qty: deviceBoxes, note: "one per gang" },
        { item: "Deep device box", spec: "Ø 60, 60 mm deep", qty: deep, note: "where 3+ cables meet" },
        { item: "Connection box", spec: "for hardwired appliances", qty: hardwired.length },
        { item: "Room junction box", spec: "IP54 where in the attic", qty: rjb },
      ].filter((r) => r.qty > 0),
    },
    {
      title: "Sockets and switches",
      rows: [
        ...[...byGang].sort((a, b) => a[0] - b[0]).map(([g, qty]) => ({
          item: g === 1 ? "Socket, 1-gang" : `Socket, ${g}-gang`,
          spec: g === 1 ? "insert + frame" : `${g} inserts + ${g}-gang frame`,
          qty,
        })),
        ...[...switchKinds].map(([item, qty]) => ({ item, spec: "insert + frame", qty })),
      ],
    },
    {
      title: "Lights",
      rows: [
        { item: "Ceiling light outlet", spec: "no fitting", qty: ceilingLights },
        { item: "Wall light outlet", spec: "no fitting", qty: wallLights },
      ].filter((r) => r.qty > 0),
    },
    {
      title: "Joints",
      rows: [
        { item: "Wago 221-412", spec: "2 conductors", qty: wagoTotals[2] },
        { item: "Wago 221-413", spec: "3 conductors", qty: wagoTotals[3] },
        { item: "Wago 221-415", spec: "5 conductors", qty: wagoTotals[5] },
        { item: "Jumper", spec: "MCu 1.5, 10 cm", qty: wagoTotals.jumpers },
      ].filter((r) => r.qty > 0),
    },
    ...protectionGroups,
  ];

  const cableM = cables.reduce((s, c) => s + c.metres, 0) + wires.reduce((s, w) => s + w.metres, 0);
  const out: Bom = {
    pieces,
    cables,
    wires,
    segments,
    segmentByNo: new Map(segments.map((s) => [s.no, s])),
    conduits,
    parts,
    joints,
    wagoTotals,
    drills,
    noRoute,
    totals: {
      cableM,
      conduitM: conduits.reduce((s, c) => s + c.metres, 0),
      boxes: deviceBoxes + deep + hardwired.length + rjb,
      wagos: wagoTotals[2] + wagoTotals[3] + wagoTotals[5],
      drills: drills.reduce((s, d) => s + d.qty, 0),
      segments: segments.length,
    },
  };
  cache = { plan, result, po: ps.o, rcbo: ps.rcbo, out };
  return out;
}

export const KIND_LABEL: Record<SegKind, string> = {
  attic: "Attic",
  drop: "Drop",
  "wall-zone": "Wall zone",
  "device-stub": "Device stub",
};

export const fmtM = (m: number) => `${m.toFixed(1)} m`;
export const fmtPct = (n: number) => `${Math.round(n)} %`;
