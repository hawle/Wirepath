// PROTOTYPE (throwaway, branch prototype/circuits-protection, ticket #233): a fake protection
// suggestion so the Circuits and Circuit diagram screens have MCBs, RCDs, Meters, phases, loads,
// routed lengths, voltage drop and rule Warnings to show. Numbers follow #227/#229/#231/#232 roughly;
// nothing here is the real engine. State lives in memory only.
import { circuitSummary, supplyPath, type Plan } from "@wirepath/engine";
import { create } from "zustand";
import { circuitHeading } from "../circuits/heading.ts";

export type Variant = "A" | "B" | "C" | "D" | "E";
export const VARIANTS: readonly { key: Variant; name: string }[] = [
  { key: "A", name: "Columns" },
  { key: "B", name: "List + detail" },
  { key: "C", name: "Board strip + grid" },
  { key: "D", name: "Outline" },
  { key: "E", name: "Lanes" },
];
export type Grouping = "board" | "kind";

export interface Meter {
  id: string;
  name: string;
  short: string;
  phases: 1 | 3;
  mainFuseA: number;
}
export const METERS: readonly Meter[] = [
  { id: "main", name: "Main meter", short: "Main", phases: 3, mainFuseA: 25 },
  { id: "night", name: "Night meter (H-tariff)", short: "Night", phases: 1, mainFuseA: 16 },
];

export interface Rcd {
  id: string;
  label: string;
  meterId: string;
  ratingA: number;
  poles: 2 | 4;
}

export type Phase = 1 | 2 | 3 | "3P";
export type Field = "mcb" | "rcd" | "phase" | "meter";

export interface CircuitProtection {
  circuitId: string;
  label: string;
  name: string;
  feeds: string;
  meterId: string;
  /** null = RCBO per circuit; "none" = on no RCD (user removed it). */
  rcdId: string | "none" | null;
  mcb: { curve: "B" | "C"; ratingA: number; poles: 1 | 3 };
  phase: Phase;
  crossSectionMm2: number;
  loadW: number;
  currentA: number;
  lengthM: number | null;
  dropPct: number | null;
  outlets: number;
  locked: readonly Field[];
}

export type Severity = "safety" | "warning";
export interface ProtoFix {
  label: string;
  apply: () => void;
}
export interface ProtoWarning {
  key: string;
  kind: string;
  severity: Severity;
  text: string;
  detail?: string;
  circuitIds: readonly string[];
  unverified: boolean;
  fixes: readonly ProtoFix[];
}

interface Overrides {
  mcb: Record<string, CircuitProtection["mcb"]>;
  rcd: Record<string, string | "none" | null>;
  phase: Record<string, Phase>;
  meter: Record<string, string>;
  /** Bigger cable chosen by a fix. */
  section: Record<string, number>;
}

interface ProtoState {
  variant: Variant;
  group: Grouping;
  setGroup(g: Grouping): void;
  rcbo: boolean;
  verified: boolean;
  o: Overrides;
  warningsOpen: boolean;
  focusCircuit: string | null;
  setVariant(v: Variant): void;
  set(field: Field, circuitId: string, value: unknown): void;
  setSection(circuitId: string, mm2: number): void;
  unlock(circuitId: string, field?: Field): void;
  setRcbo(on: boolean): void;
  setVerified(on: boolean): void;
  setWarningsOpen(open: boolean): void;
  setFocus(id: string | null): void;
}

const initialVariant = (): Variant => {
  const v = new URLSearchParams(location.search).get("layout");
  // PROTOTYPE (#234): #233 chose layout C.
  return VARIANTS.some((x) => x.key === v) ? (v as Variant) : "C";
};
const initialGrouping = (): Grouping =>
  new URLSearchParams(location.search).get("group") === "kind" ? "kind" : "board";
const setParam = (key: string, value: string) => {
  const url = new URL(location.href);
  url.searchParams.set(key, value);
  history.replaceState(null, "", url);
};

export const protoStore = create<ProtoState>((set) => ({
  variant: initialVariant(),
  group: initialGrouping(),
  setGroup(group) {
    setParam("group", group);
    set({ group });
  },
  rcbo: false,
  verified: false,
  // Seeded: the user took the water heater off its RCD (a locked edit), so a red Safety Warning shows.
  o: { mcb: {}, rcd: { "__heater__": "none" }, phase: {}, meter: {}, section: {} },
  warningsOpen: false,
  focusCircuit: null,
  setVariant(variant) {
    setParam("layout", variant);
    set({ variant });
  },
  set(field, circuitId, value) {
    set((s) => ({ o: { ...s.o, [field]: { ...s.o[field], [circuitId]: value } } }));
  },
  setSection(circuitId, mm2) {
    set((s) => ({ o: { ...s.o, section: { ...s.o.section, [circuitId]: mm2 } } }));
  },
  unlock(circuitId, field) {
    set((s) => {
      const o = { ...s.o } as Overrides;
      for (const f of field ? [field] : (["mcb", "rcd", "phase", "meter"] as const)) {
        const next = { ...o[f] } as Record<string, unknown>;
        delete next[circuitId];
        if (circuitId === heaterId) delete next["__heater__"];
        (o as unknown as Record<string, unknown>)[f] = next;
      }
      return { o };
    });
  },
  setRcbo: (rcbo) => set({ rcbo }),
  setVerified: (verified) => set({ verified }),
  setWarningsOpen: (warningsOpen) => set({ warningsOpen }),
  setFocus: (focusCircuit) => set({ focusCircuit }),
}));
export const useProto = protoStore;

/** The water heater's Circuit (added by boot.ts), found by its device type. */
let heaterId = "";

const typeOf = (plan: Plan, deviceId: string) => {
  const d = plan.devices.find((x) => x.id === deviceId);
  return plan.catalog.deviceTypes.find((t) => t.id === d?.type);
};

/** Metres of one Cable's Route, from the saved Segments. */
function cableLengths(plan: Plan): Map<string, number> {
  const byRoute = new Map<string, number>();
  for (const s of plan.segments) {
    let mm = 0;
    for (let i = 1; i < s.path.length; i++) {
      const a = s.path[i - 1]!;
      const b = s.path[i]!;
      mm += Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);
    }
    byRoute.set(s.routeId, (byRoute.get(s.routeId) ?? 0) + mm);
  }
  const out = new Map<string, number>();
  for (const r of plan.routes) out.set(r.cableId, (byRoute.get(r.id) ?? 0) / 1000);
  return out;
}

export interface Protection {
  circuits: CircuitProtection[];
  rcds: Rcd[];
  byId: Map<string, CircuitProtection>;
  phaseLoadA: Record<string, [number, number, number]>;
  warnings: ProtoWarning[];
}

let cache: { plan: Plan; s: ProtoState; out: Protection } | null = null;

export function protection(plan: Plan, s: ProtoState): Protection {
  if (cache && cache.plan === plan && cache.s.o === s.o && cache.s.rcbo === s.rcbo && cache.s.verified === s.verified)
    return cache.out;
  const lengths = cableLengths(plan);
  const routed = plan.segments.length > 0;
  const list: CircuitProtection[] = [];
  for (const c of plan.circuits) {
    const h = circuitHeading(plan, c);
    const summary = circuitSummary(plan, c.id)!;
    const types = c.deviceIds.map((id) => typeOf(plan, id));
    if (types.some((t) => t?.id === "water-heater")) heaterId = c.id;
    const three = types.some((t) => t?.phases === 3);
    const raw = types.reduce((n, t) => n + (t?.designLoadW ?? 0), 0);
    const loadW = summary.feeds === "sockets" ? Math.max(raw, 2000) : raw;
    const currentA = three ? loadW / (Math.sqrt(3) * 400) : loadW / 230;
    const outlets = types.filter((t) => t?.kind === "socket").length;
    let mcb: CircuitProtection["mcb"] =
      summary.feeds === "lights"
        ? { curve: "B", ratingA: 10, poles: 1 }
        : { curve: "B", ratingA: currentA > 16 * 0.8 ? 20 : 16, poles: three ? 3 : 1 };
    mcb = s.o.mcb[c.id] ?? mcb;
    const crossSectionMm2 = s.o.section[c.id] ?? (mcb.ratingA <= 10 ? 1.5 : mcb.ratingA <= 16 ? 2.5 : 4);
    let lengthM: number | null = null;
    if (routed) {
      let far = 0;
      for (const id of c.deviceIds) {
        const m = supplyPath(plan, id).reduce((n, cid) => n + (lengths.get(cid) ?? 0), 0);
        far = Math.max(far, m);
      }
      lengthM = far > 0 ? far + 1 + 0.4 * Math.min(c.deviceIds.length, 4) : null;
    }
    // PROTOTYPE: the washing machine circuit's length is inflated so one voltage-drop Warning shows.
    if (lengthM !== null && h.summary.name.includes("Washing")) lengthM *= 4;
    const b = three ? 1 : 2;
    const dropPct =
      lengthM === null ? null : (100 * b * (0.0225 / crossSectionMm2) * lengthM * currentA) / 230;
    list.push({
      circuitId: c.id,
      label: c.label,
      name: h.summary.name,
      feeds: summary.feeds,
      meterId: c.id === heaterId ? "night" : "main",
      rcdId: null,
      mcb,
      phase: three ? "3P" : 1,
      crossSectionMm2,
      loadW,
      currentA,
      lengthM,
      dropPct,
      outlets,
      locked: [],
    });
  }
  // Meter: proposal, then the user's moves.
  for (const p of list) p.meterId = s.o.meter[p.circuitId] ?? p.meterId;
  // Phases: largest first onto the least loaded, per Meter.
  const phaseLoadA: Record<string, [number, number, number]> = {};
  for (const m of METERS) {
    const load: [number, number, number] = [0, 0, 0];
    const on = list.filter((p) => p.meterId === m.id);
    // Phase sums use the diversity factors (Rules): sockets 0.3, appliances 0.7, lights 1.
    const div = (p: CircuitProtection) => p.currentA * (p.feeds === "sockets" ? 0.3 : p.feeds === "lights" ? 1 : 0.7);
    for (const p of on.filter((p) => p.phase === "3P")) for (let i = 0; i < 3; i++) load[i]! += div(p);
    const singles = on.filter((p) => p.phase !== "3P").sort((a, b) => b.currentA - a.currentA);
    for (const p of singles) {
      let ph: 1 | 2 | 3 = 1;
      if (m.phases === 3) {
        const min = Math.min(...load);
        ph = (load.indexOf(min) + 1) as 1 | 2 | 3;
      }
      const locked = s.o.phase[p.circuitId];
      if (locked !== undefined && locked !== "3P") ph = locked;
      p.phase = ph;
      load[ph - 1]! += div(p);
    }
    phaseLoadA[m.id] = load;
  }
  // RCDs: per Meter, lights apart from sockets, ≤ 6 each, ≥ 2 on the main Meter.
  const rcds: Rcd[] = [];
  let n = 0;
  for (const m of METERS) {
    const on = list.filter((p) => p.meterId === m.id);
    if (on.length === 0) continue;
    if (s.rcbo) continue;
    const lights = on.filter((p) => p.feeds === "lights");
    const rest = on.filter((p) => p.feeds !== "lights");
    const groups: CircuitProtection[][] = [];
    for (const g of [lights, rest]) for (let i = 0; i < g.length; i += 6) groups.push(g.slice(i, i + 6));
    if (m.id === "main" && groups.length < 2) groups.push([]);
    for (const g of groups.filter((g) => g.length > 0 || m.id === "main")) {
      n += 1;
      const rcd: Rcd = {
        id: `rcd-${n}`,
        label: `RCD ${n}`,
        meterId: m.id,
        ratingA: 40,
        poles: m.phases === 3 ? 4 : 2,
      };
      rcds.push(rcd);
      for (const p of g) p.rcdId = rcd.id;
    }
  }
  for (const p of list) {
    const want = s.o.rcd[p.circuitId] ?? (p.circuitId === heaterId ? s.o.rcd["__heater__"] : undefined);
    if (want !== undefined && !s.rcbo) p.rcdId = want;
  }
  for (const p of list) {
    const locked: Field[] = [];
    if (s.o.mcb[p.circuitId]) locked.push("mcb");
    if (s.o.rcd[p.circuitId] !== undefined || (p.circuitId === heaterId && s.o.rcd["__heater__"] !== undefined))
      locked.push("rcd");
    if (s.o.phase[p.circuitId] !== undefined) locked.push("phase");
    if (s.o.meter[p.circuitId] !== undefined) locked.push("meter");
    p.locked = locked;
  }
  const byId = new Map(list.map((p) => [p.circuitId, p]));
  const out: Protection = { circuits: list, rcds, byId, phaseLoadA, warnings: [] };
  out.warnings = warningsOf(out, s);
  cache = { plan, s, out };
  return out;
}

const st = () => protoStore.getState();

function warningsOf(p: Protection, s: ProtoState): ProtoWarning[] {
  const out: ProtoWarning[] = [];
  const unverified = !s.verified;
  for (const c of p.circuits) {
    if (c.rcdId === "none") {
      const rcd = p.rcds.find((r) => r.meterId === c.meterId);
      out.push({
        key: `rcd30-${c.circuitId}`,
        kind: "No 30 mA protection",
        severity: "safety",
        text: `${c.label} ${c.name} has no 30 mA RCD`,
        detail: "Required for sockets up to 32 A, dwelling lighting and every bathroom circuit (MSZ HD 60364-4-41 411.3.3).",
        circuitIds: [c.circuitId],
        unverified,
        fixes: [
          ...(rcd ? [{ label: `Put it on ${rcd.label}`, apply: () => st().set("rcd", c.circuitId, rcd.id) }] : []),
          { label: "Use an RCBO", apply: () => st().set("rcd", c.circuitId, null) },
        ],
      });
    }
    if (c.dropPct !== null && c.dropPct > 3 && c.feeds !== "lights") {
      const bigger = c.crossSectionMm2 < 2.5 ? 2.5 : c.crossSectionMm2 < 4 ? 4 : 6;
      out.push({
        key: `drop-${c.circuitId}`,
        kind: "Voltage drop",
        severity: "warning",
        text: `${c.label} ${c.name}: voltage drop ${c.dropPct.toFixed(1)} % (limit 3 % after 1 % upstream)`,
        detail: `${c.lengthM!.toFixed(0)} m routed, ${c.currentA.toFixed(1)} A, ${c.crossSectionMm2} mm².`,
        circuitIds: [c.circuitId],
        unverified,
        fixes: [
          { label: `Use ${bigger} mm² cable`, apply: () => st().setSection(c.circuitId, bigger) },
          { label: "Split the Circuit", apply: () => alert("PROTOTYPE: splits the Circuit in two (#229).") },
        ],
      });
    }
    if (c.outlets > 6)
      out.push({
        key: `outlets-${c.circuitId}`,
        kind: "Too many outlets",
        severity: "warning",
        text: `${c.label} ${c.name}: ${c.outlets} outlets (limit 6)`,
        circuitIds: [c.circuitId],
        unverified,
        fixes: [{ label: "Split the Circuit", apply: () => alert("PROTOTYPE: split") }],
      });
    if (c.currentA > c.mcb.ratingA * 0.8)
      out.push({
        key: `load-${c.circuitId}`,
        kind: "Load over breaker",
        severity: "warning",
        text: `${c.label} ${c.name}: ${(c.loadW / 1000).toFixed(1)} kW is over ${c.mcb.curve}${c.mcb.ratingA} × 0.8`,
        circuitIds: [c.circuitId],
        unverified: false,
        fixes: [
          {
            label: `Use ${c.mcb.curve}${c.mcb.ratingA + 4 > 20 ? 25 : c.mcb.ratingA === 10 ? 16 : 20}`,
            apply: () =>
              st().set("mcb", c.circuitId, { ...c.mcb, ratingA: c.mcb.ratingA === 10 ? 16 : c.mcb.ratingA === 16 ? 20 : 25 }),
          },
        ],
      });
    if (c.mcb.ratingA >= 16 && c.crossSectionMm2 < 2.5)
      out.push({
        key: `section-${c.circuitId}`,
        kind: "Breaker too big for cable",
        severity: "safety",
        text: `${c.label} ${c.name}: ${c.mcb.curve}${c.mcb.ratingA} on ${c.crossSectionMm2} mm² cable`,
        circuitIds: [c.circuitId],
        unverified,
        fixes: [
          { label: "Use B10", apply: () => st().set("mcb", c.circuitId, { ...c.mcb, ratingA: 10 }) },
          { label: "Use 2.5 mm² cable", apply: () => st().setSection(c.circuitId, 2.5) },
        ],
      });
  }
  for (const r of p.rcds) {
    const on = p.circuits.filter((c) => c.rcdId === r.id);
    if (on.length > 6)
      out.push({
        key: `rcdmax-${r.id}`,
        kind: "Too many Circuits on an RCD",
        severity: "warning",
        text: `${r.label} has ${on.length} Circuits (limit 6)`,
        circuitIds: on.map((c) => c.circuitId),
        unverified,
        fixes: [{ label: "Move the last one to a new RCD", apply: () => alert("PROTOTYPE: adds an RCD") }],
      });
  }
  for (const m of METERS) {
    const load = p.phaseLoadA[m.id];
    if (!load || m.phases === 1) continue;
    const max = Math.max(...load);
    const min = Math.min(...load);
    if (max > m.mainFuseA || max - min > 0.25 * m.mainFuseA)
      out.push({
        key: `balance-${m.id}`,
        kind: "Phase balance",
        severity: "warning",
        text: `${m.name}: L1 ${load[0].toFixed(1)} A · L2 ${load[1].toFixed(1)} A · L3 ${load[2].toFixed(1)} A — unbalanced`,
        detail: `Main fuse ${m.mainFuseA} A.`,
        circuitIds: [],
        unverified: false,
        fixes: [
          {
            label: "Rebalance phases",
            apply: () => {
              const o = st().o;
              protoStore.setState({ o: { ...o, phase: {} } });
            },
          },
        ],
      });
  }
  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "safety" ? -1 : 1));
}

export const fmtMcb = (m: CircuitProtection["mcb"]) => `${m.curve}${m.ratingA}${m.poles === 3 ? " 3P" : ""}`;
export const fmtPhase = (p: Phase) => (p === "3P" ? "L1–L3" : `L${p}`);
export const fmtKw = (w: number) => (w >= 1000 ? `${(w / 1000).toFixed(1)} kW` : `${Math.round(w)} W`);
export const rcdName = (p: Protection, id: CircuitProtection["rcdId"]) =>
  id === null ? "RCBO" : id === "none" ? "No RCD" : (p.rcds.find((r) => r.id === id)?.label ?? id);
