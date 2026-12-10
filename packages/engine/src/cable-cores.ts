import type { ConductorRole } from "./derived.ts";
import { cableId } from "./derived-ids.ts";
import { compareIds } from "./ids.ts";
import type { CableKind, CableType, Plan } from "./schema.ts";

/*
 * Core roles per cable (Milestone 5, PRD #256 stories 1–8, spec "Cable types and cores").
 *
 * - Feeder / Hub link: L, N, PE plus the cores riding through it; socket chain hop: L, N, PE;
 *   light chain hop: Ls, N, PE (a chain hop carries what every device after it needs); Direct
 *   connection: L, N, PE. A 3-phase Circuit has L1, L2, L3 for L.
 * - Switching happens in the Room junction box, so each switch has its own switch cable: L, PE,
 *   Ls per one-way gang, plus N when neutral-at-switch is on. A two-way gang has a common (L at the
 *   first switch, Ls at the last) and 2 Travelers per neighbour; an intermediate one 4 Travelers.
 *   An Impulse relay's pushbutton gives L and Lp. An L comes from each Circuit the gangs light.
 * - Riding cores: a Switched line whose switch and lights hang off different boxes, an Impulse
 *   relay's Ls and Lp (the relay sits in the board), and two-way Travelers ride the Circuit's
 *   Feeder and Hub links between the boxes they join. Travelers meet in the lights' box.
 * - Type: the catalog Sheathed cable with the fewest cores that carries the roles, in the
 *   Circuit's Cross-section; extra cores are Spare cores. Past the largest one the roles split
 *   into parallel cables: the first gets L, N, PE and as many extras as fit, each further cable
 *   its own PE and the rest, with Lp lines kept together.
 */

/** One core's job on a cable: its role, and whose it is. */
export interface Core {
  readonly role: ConductorRole;
  /** The Circuit the conductor belongs to (a switch on two Circuits has an L of each). */
  readonly circuitId: string;
  /** The Switched output of an Ls, Lp or Traveler; absent for an Ls of a light no switch controls. */
  readonly outputId?: string;
  /** A Traveler's number within its output: 1 and 2 join the first two switches, 3 and 4 the next. */
  readonly traveler?: number;
}

/** What one Cable carries: its roles in core order, its saved type, and how the type fits. */
export interface CableCores {
  readonly cableId: string;
  /** In core order: L (L1, L2, L3), N, PE, then Ls, Lp and Travelers. */
  readonly cores: readonly Core[];
  /** The Cable's catalog type (the proposal's, or the one the user locked). */
  readonly typeId: string;
  /** The type the proposal picks: the Sheathed cable with the fewest cores that carries the roles. */
  readonly proposedTypeId: string | undefined;
  /** The Sheathed types of its Cross-section that carry the roles, fewest cores first: the Inspector's choice. */
  readonly fittingTypeIds: readonly string[];
  /** Cores of the type no role uses (0 for Single cores: one wire per role). */
  readonly spareCores: number;
  /** Roles the type has no core for: "Cable has too few cores" when above 0. */
  readonly missingCores: number;
  /** 1 for a cable on its own or the first of an overflow split; 2, 3… for its parallel cables. */
  readonly parallel: number;
  /** How many parallel cables the roles of these ends take (1: no overflow). */
  readonly parallelCount: number;
}

type Cable = Plan["cables"][number];
type Output = Plan["switchedOutputs"][number];
type Ends = Pick<Cable, "circuitId" | "kind" | "from" | "to">;

const RANK: Record<ConductorRole, number> = {
  L: 0,
  L1: 1,
  L2: 2,
  L3: 3,
  N: 4,
  PE: 5,
  Ls: 6,
  Lp: 7,
  traveler: 8,
};
const BASE: ReadonlySet<ConductorRole> = new Set(["L", "L1", "L2", "L3", "N", "PE"]);

const keyOf = (core: Core) => `${core.role}|${core.circuitId}|${core.outputId ?? ""}|${core.traveler ?? 0}`;
/** The key `rolesByEnds` gives a cable's ends (parallel cables share it). */
export const endsKey = (c: Ends): string => `${c.circuitId}|${c.kind}|${c.from}|${c.to}`;

/** Roles in core order; an L of the cable's own Circuit before another Circuit's. */
function inCoreOrder(cores: Iterable<Core>, circuitId: string): Core[] {
  const unique = new Map<string, Core>();
  for (const core of cores) if (!unique.has(keyOf(core))) unique.set(keyOf(core), core);
  const own = (c: Core) => (c.circuitId === circuitId ? 0 : 1);
  return [...unique.values()].sort(
    (a, b) =>
      RANK[a.role] - RANK[b.role] ||
      own(a) - own(b) ||
      compareIds(a.circuitId, b.circuitId) ||
      compareIds(a.outputId ?? "", b.outputId ?? "") ||
      (a.traveler ?? 0) - (b.traveler ?? 0),
  );
}

/** The types of one kind a Circuit's cables are picked from: its Cross-section's, else the nearest. */
function candidates(plan: Plan, crossSectionMm2: number, kind: CableType["kind"] = "sheathed"): CableType[] {
  const sheathed = plan.catalog.cableTypes.filter((t) => t.kind === kind);
  const exact = sheathed.filter((t) => t.crossSectionMm2 === crossSectionMm2);
  if (exact.length > 0 || sheathed.length === 0) return exact;
  // None in the Cross-section: the next bigger one, else the biggest there is.
  const sizes = [...new Set(sheathed.map((t) => t.crossSectionMm2))].sort((a, b) => a - b);
  const size = sizes.find((s) => s >= crossSectionMm2) ?? sizes.at(-1)!;
  return sheathed.filter((t) => t.crossSectionMm2 === size);
}

/**
 * The Single cores type for a Circuit: its Cross-section's (MCu 1.5, 2.5, 4), else the next bigger,
 * else the biggest there is; undefined when the catalog has none.
 */
export function singleCoreTypeId(plan: Plan, circuitId: string): string | undefined {
  const crossSection = plan.circuits.find((c) => c.id === circuitId)?.crossSectionMm2 ?? 0;
  return candidates(plan, crossSection, "single-core")[0]?.id;
}

/** Fewest cores first, the lower id on a tie. */
const byCores = (a: CableType, b: CableType) => a.cores - b.cores || compareIds(a.id, b.id);

/** The type with the fewest cores that carries `count` roles (the lower id on a tie); else the largest. */
function fewestCores(types: readonly CableType[], count: number): CableType | undefined {
  const sorted = [...types].sort(byCores);
  const most = Math.max(...sorted.map((t) => t.cores));
  return sorted.find((t) => t.cores >= count) ?? sorted.find((t) => t.cores === most);
}

/**
 * Split roles past `maxCores` into parallel cables: the first keeps L, N, PE and takes extras
 * while they fit, each further cable gets its own PE. Extras go first-fit in core order; a
 * Traveler pair stays on one cable, and so do an output's Lp lines all together where they fit.
 */
function split(cores: readonly Core[], maxCores: number, circuitId: string): Core[][] {
  if (cores.length <= maxCores) return [[...cores]];
  const base = cores.filter((c) => BASE.has(c.role));
  const extras = cores.filter((c) => !BASE.has(c.role));
  const fresh = maxCores - 1;
  if (base.length > maxCores || fresh < 1) return [[...cores]];
  // Bundles that stay together: each Ls, each Traveler pair, all the Lp lines (in pieces when
  // more than a fresh cable holds).
  const bundles: Core[][] = [];
  const pairs = new Map<string, Core[]>();
  const lps: Core[] = [];
  for (const core of extras) {
    if (core.role === "Lp") lps.push(core);
    else if (core.role === "traveler") {
      const key = `${core.outputId}|${Math.ceil((core.traveler ?? 1) / 2)}`;
      const pair = pairs.get(key);
      if (pair === undefined) {
        const bundle = [core];
        pairs.set(key, bundle);
        bundles.push(bundle);
      } else pair.push(core);
    } else bundles.push([core]);
  }
  for (let i = 0; i < lps.length; i += fresh) bundles.push(lps.slice(i, i + fresh));
  bundles.sort((a, b) => RANK[a[0]!.role] - RANK[b[0]!.role]);

  const parts: Core[][] = [[...base]];
  const pe: Core = { role: "PE", circuitId };
  for (const bundle of bundles) {
    let part = parts.find((p) => p.length + bundle.length <= maxCores);
    if (part === undefined) {
      part = [pe];
      parts.push(part);
    }
    part.push(...bundle);
  }
  return parts;
}

/** Per Circuit: where its boxes are in Feeder / Hub link order, and the cable into each. */
interface CircuitShape {
  /** Box ids, Feeder / Hub link order from the board. */
  readonly boxes: string[];
  /** The Feeder or Hub link that reaches each box, by box id. */
  readonly into: Map<string, Ends>;
  /** The box each device hangs off (the start of its chain, or its switch cable's box). */
  readonly hostBox: Map<string, string>;
}

function shapeOf(cables: readonly Ends[]): CircuitShape {
  const feeder = cables.find((c) => c.kind === "feeder");
  const hubs = cables.filter((c) => c.kind === "hub-link");
  const boxes: string[] = [];
  const into = new Map<string, Ends>();
  const first = feeder?.to ?? hubs.find((h) => !hubs.some((o) => o.to === h.from))?.from;
  if (feeder !== undefined) into.set(feeder.to, feeder);
  for (let at = first; at !== undefined && !boxes.includes(at);) {
    boxes.push(at);
    const from: string = at;
    const hub = hubs.find((h) => h.from === from);
    if (hub !== undefined) into.set(hub.to, hub);
    at = hub?.to;
  }
  const hostBox = new Map<string, string>();
  const boxSet = new Set(boxes);
  const next = new Map<string, string[]>();
  for (const c of cables)
    if (c.kind === "chain-hop" || c.kind === "switch-cable")
      next.set(c.from, [...(next.get(c.from) ?? []), c.to]);
  for (const box of boxes) {
    const queue = [...(next.get(box) ?? [])];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (hostBox.has(id) || boxSet.has(id)) continue;
      hostBox.set(id, box);
      queue.push(...(next.get(id) ?? []));
    }
  }
  return { boxes, into, hostBox };
}

/** The Feeder and Hub links between two boxes of a Circuit (`null`: from the board); none when either is off it. */
function path(shape: CircuitShape, a: string | null, b: string): Ends[] {
  const j = shape.boxes.indexOf(b);
  const i = a === null ? -1 : shape.boxes.indexOf(a);
  if (j < 0 || (a !== null && i < 0) || i === j) return [];
  if (i === -1 && !shape.into.has(shape.boxes[0]!)) return [];
  const [lo, hi] = i < j ? [i, j] : [j, i];
  return shape.boxes.slice(lo + 1, hi + 1).flatMap((box) => {
    const c = shape.into.get(box);
    return c === undefined ? [] : [c];
  });
}

/**
 * The roles of every cable, by ends (parallel cables share their ends), worked out from the
 * Plan's devices, Switched outputs and preferences and the given cables' kinds and ends.
 */
export function rolesByEnds(plan: Plan, cables: readonly Ends[]): Map<string, Core[]> {
  const kindOf = new Map(plan.catalog.deviceTypes.map((t) => [t.id, t]));
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const typeOf = (id: string) => kindOf.get(devices.get(id)?.type ?? "");
  const neutralAtSwitch = plan.preferences.neutralAtSwitch;

  // In ends order, so the shapes (and which box a device hangs off) never follow the Plan's order.
  const byCircuit = new Map<string, Ends[]>();
  const seen = new Set<string>();
  for (const c of [...cables].sort((a, b) => compareIds(endsKey(a), endsKey(b)))) {
    if (seen.has(endsKey(c))) continue;
    seen.add(endsKey(c));
    byCircuit.set(c.circuitId, [...(byCircuit.get(c.circuitId) ?? []), c]);
  }
  const shapes = new Map([...byCircuit].map(([id, list]) => [id, shapeOf(list)]));
  // A device hangs off one box, whichever Circuit's cable reaches it (box ids are per room).
  const hostBox = new Map<string, string>();
  for (const shape of shapes.values()) for (const [id, box] of shape.hostBox) hostBox.set(id, box);
  const lines = (circuitId: string): Core[] => {
    const circuit = plan.circuits.find((c) => c.id === circuitId);
    const threePhase = circuit?.deviceIds.some((id) => typeOf(id)?.phases === 3) === true;
    return threePhase
      ? (["L1", "L2", "L3"] as const).map((role) => ({ role, circuitId }))
      : [{ role: "L", circuitId }];
  };

  const outputs = [...plan.switchedOutputs].sort((a, b) => compareIds(a.id, b.id));
  const outputOfLight = new Map<string, Output>();
  for (const o of outputs) for (const id of o.lightIds) if (!outputOfLight.has(id)) outputOfLight.set(id, o);
  const outputOfGang = new Map<string, Output>();
  for (const o of outputs) for (const s of o.switches) outputOfGang.set(`${s.deviceId}:${s.gang}`, o);
  // Per output: its lights' boxes (board first), the box its Travelers meet in, and its switches
  // in traveler order. Travelers meet in the lights' box, unless every switch hangs off one box
  // (then nothing has to reach another box). A two-way end switch in the meeting box takes the Ls
  // common, so its Ls needs no ride to get there.
  const lightBoxesOf = new Map<string, string[]>();
  const meetOf = new Map<string, string | undefined>();
  const orderOf = new Map<string, Output["switches"]>();
  for (const o of outputs) {
    const shape = shapes.get(o.circuitId);
    const at = (box: string) => shape?.boxes.indexOf(box) ?? -1;
    const boxes = [...new Set(o.lightIds.flatMap((id) => hostBox.get(id) ?? []))].sort(
      (a, b) => at(a) - at(b) || compareIds(a, b),
    );
    lightBoxesOf.set(o.id, boxes);
    const switchBoxes = new Set(o.switches.map((s) => hostBox.get(s.deviceId)));
    const shared = switchBoxes.size === 1 ? [...switchBoxes][0] : undefined;
    const meet = shared ?? boxes[0];
    meetOf.set(o.id, meet);
    const order = [...o.switches].sort((a, b) => compareIds(a.deviceId, b.deviceId) || a.gang - b.gang);
    const inMeet = (s: Output["switches"][number] | undefined) =>
      s !== undefined && meet !== undefined && hostBox.get(s.deviceId) === meet;
    if (order.length > 1 && inMeet(order[0]) && !inMeet(order.at(-1))) order.reverse();
    orderOf.set(o.id, order);
  }
  const travelers = (o: Output, pair: number): Core[] => [
    { role: "traveler", circuitId: o.circuitId, outputId: o.id, traveler: 2 * pair - 1 },
    { role: "traveler", circuitId: o.circuitId, outputId: o.id, traveler: 2 * pair },
  ];

  const roles = new Map<string, Core[]>();
  const circuitOfKey = new Map<string, string>();
  const add = (c: Ends, cores: readonly Core[]) => {
    circuitOfKey.set(endsKey(c), c.circuitId);
    roles.set(endsKey(c), [...(roles.get(endsKey(c)) ?? []), ...cores]);
  };

  // Each cable's own roles.
  for (const [circuitId, list] of byCircuit) {
    const hops = new Map(list.filter((c) => c.kind === "chain-hop").map((c) => [c.from, c.to]));
    for (const c of list) {
      const own: Core[] = [
        { role: "N", circuitId },
        { role: "PE", circuitId },
      ];
      if (c.kind === "chain-hop") {
        // Everything from this hop's device on down the chain.
        for (
          let at: string | undefined = c.to, n = 0;
          at !== undefined && n <= hops.size;
          at = hops.get(at), n++
        ) {
          if (typeOf(at)?.kind === "light") {
            const o = outputOfLight.get(at);
            own.push({ role: "Ls", circuitId, ...(o === undefined ? {} : { outputId: o.id }) });
          } else own.push(...lines(circuitId));
        }
      } else if (c.kind === "switch-cable") {
        own.length = 0;
        own.push({ role: "PE", circuitId });
        if (neutralAtSwitch) own.push({ role: "N", circuitId });
        const gangs = devices.get(c.to)?.gangs ?? typeOf(c.to)?.gangs ?? 1;
        let linked = false;
        for (let gang = 1; gang <= gangs; gang++) {
          const o = outputOfGang.get(`${c.to}:${gang}`);
          if (o === undefined) continue;
          linked = true;
          const supply: Core = { role: "L", circuitId: o.circuitId };
          if (o.mode === "impulse-relay") {
            own.push(supply, { role: "Lp", circuitId: o.circuitId, outputId: o.id });
            continue;
          }
          const order = orderOf.get(o.id)!;
          const k = order.findIndex((s) => s.deviceId === c.to && s.gang === gang);
          const m = order.length;
          if (m === 1) own.push(supply, { role: "Ls", circuitId: o.circuitId, outputId: o.id });
          else {
            if (k === 0) own.push(supply);
            if (k === m - 1) own.push({ role: "Ls", circuitId: o.circuitId, outputId: o.id });
            if (k > 0) own.push(...travelers(o, k));
            if (k < m - 1) own.push(...travelers(o, k + 1));
          }
        }
        // A switch that controls nothing still gets its L.
        if (!linked) own.push({ role: "L", circuitId });
      } else own.push(...lines(circuitId));
      add(c, own);
    }
  }

  // Riding cores, along the Feeder and Hub links of the output's Circuit.
  for (const o of outputs) {
    const shape = shapes.get(o.circuitId);
    if (shape === undefined) continue;
    const ride = (from: string | null | undefined, to: string | undefined, cores: readonly Core[]) => {
      if (from === undefined || to === undefined) return;
      for (const c of path(shape, from, to)) add(c, cores);
    };
    const lightBoxes = lightBoxesOf.get(o.id)!;
    const ls: Core = { role: "Ls", circuitId: o.circuitId, outputId: o.id };
    const order = orderOf.get(o.id)!;
    if (o.mode === "impulse-relay") {
      // The relay is in the board: Lp from each pushbutton's box, Ls out to the lights.
      const lp: Core = { role: "Lp", circuitId: o.circuitId, outputId: o.id };
      for (const s of order) ride(null, hostBox.get(s.deviceId), [lp]);
      for (const box of lightBoxes) ride(null, box, [ls]);
      continue;
    }
    const last = order.at(-1);
    const lsFrom = last === undefined ? undefined : hostBox.get(last.deviceId);
    for (const box of lightBoxes) ride(lsFrom, box, [ls]);
    if (order.length < 2) continue;
    const meet = meetOf.get(o.id);
    order.forEach((s, k) => {
      const cores = [...(k > 0 ? travelers(o, k) : []), ...(k < order.length - 1 ? travelers(o, k + 1) : [])];
      ride(hostBox.get(s.deviceId), meet, cores);
    });
  }

  for (const [key, list] of roles) roles.set(key, inCoreOrder(list, circuitOfKey.get(key)!));
  return roles;
}

/** A cable kind's name in Warnings: "Feeder", "Hub link"… */
export const CABLE_KIND_NAME: Record<CableKind, string> = {
  feeder: "Feeder",
  "hub-link": "Hub link",
  "chain-hop": "Chain hop",
  "switch-cable": "Switch cable",
  direct: "Direct connection",
};

/** One proposed cable: its ends, the roles it carries and the type the proposal picks. */
export interface ProposedCable {
  readonly id: string;
  readonly parallel: number;
  readonly cores: Core[];
  /** Undefined when the catalog has no Sheathed cable at all. */
  readonly typeId: string | undefined;
  /** Every Sheathed type that carries the roles, fewest cores first (the lower id on a tie). */
  readonly fittingTypeIds: string[];
}

/**
 * The cables one set of ends becomes: one, or several in parallel when the roles overflow the
 * largest catalog cable, each with its roles and the fewest-core type that carries them.
 */
export function cablesForRoles(plan: Plan, ends: Ends, cores: readonly Core[]): ProposedCable[] {
  const crossSection = plan.circuits.find((c) => c.id === ends.circuitId)?.crossSectionMm2 ?? 0;
  const types = candidates(plan, crossSection);
  const maxCores = Math.max(0, ...types.map((t) => t.cores));
  return split(cores, maxCores, ends.circuitId).map((part, i) => ({
    id: cableId({ ...ends, parallel: i + 1 }),
    parallel: i + 1,
    cores: part,
    typeId: fewestCores(types, part.length)?.id,
    fittingTypeIds: types
      .filter((t) => t.cores >= part.length)
      .sort(byCores)
      .map((t) => t.id),
  }));
}

const cache = new WeakMap<Plan, ReadonlyMap<string, CableCores>>();

/**
 * Every Cable's roles, type and fit, by Cable id: the seam the Inspector, Conductors, Joints and
 * the BOM read. Cached per Plan value. A saved parallel cable the roles no longer need carries none.
 */
export function cableCores(plan: Plan): ReadonlyMap<string, CableCores> {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const roles = rolesByEnds(plan, plan.cables);
  const types = new Map(plan.catalog.cableTypes.map((t) => [t.id, t]));
  const parts = new Map<string, ProposedCable & { count: number }>();
  const done = new Set<string>();
  for (const cable of plan.cables) {
    const key = endsKey(cable);
    if (done.has(key)) continue;
    done.add(key);
    const proposed = cablesForRoles(plan, cable, roles.get(key) ?? []);
    for (const p of proposed) parts.set(p.id, { ...p, count: proposed.length });
  }
  const out = new Map<string, CableCores>();
  for (const cable of plan.cables) {
    const part = parts.get(cable.id) ?? {
      id: cable.id,
      cores: [],
      parallel: 0,
      count: 0,
      typeId: undefined,
      fittingTypeIds: [],
    };
    const type = types.get(cable.type);
    const single = type?.kind === "single-core";
    const cores = type === undefined || single ? part.cores.length : type.cores;
    out.set(cable.id, {
      cableId: cable.id,
      cores: part.cores,
      typeId: cable.type,
      proposedTypeId: part.typeId,
      fittingTypeIds: part.fittingTypeIds,
      spareCores: Math.max(0, cores - part.cores.length),
      missingCores: Math.max(0, part.cores.length - cores),
      parallel: part.parallel,
      parallelCount: part.count,
    });
  }
  cache.set(plan, out);
  return out;
}
