import { compareIds, nextId } from "./ids.ts";
import { isLocked } from "./protection.ts";
import { ruleNumber } from "./rule-numbers.ts";
import { sameJson } from "./same-json.ts";
import type { Circuit, Meter, MeterId, Plan, RcdGroup } from "./schema.ts";
import { boardOrder, circuitSummary } from "./topology.ts";

/*
 * RCD groups (PRD #256 stories 51, 52, 53, 55; grilling #231): every final Circuit under a 30 mA
 * type A RCD, or its own RCBO. The topology runs `proposeRcdGroups` after the protection proposal,
 * so every edit keeps the groups up to date; a Locked 30 mA choice (field "rcd") is never changed.
 *
 * - The main Meter has at least 2 RCDs (once it has 2 Circuits), each Meter with a Circuit at least
 *   1, and no RCD more than `maxCircuitsPerRcd` (6) Circuits.
 * - Light Circuits never share an RCD with the socket Circuits of the same rooms. Kitchen sockets
 *   and appliances (dedicated or direct Circuits) fill by count: they clash with nothing.
 * - Placing a Circuit, in board order: a light Circuit takes the first RCD it may join (so the
 *   lights stay together), every other the least-full one (ties: the lower number); when none may
 *   take it, a new RCD.
 * - Sticky like phases: a Circuit keeps its RCD, and only a Circuit with none (new, or moved to
 *   another Meter) is placed. Re-proposing (Re-optimize, "Re-propose RCD groups") drops every
 *   unlocked RCD group and places every unlocked Circuit again.
 * - With RCBO per circuit on, every unlocked Circuit gets an RCBO and the RCD groups go.
 * - An RCD group's id comes from the never-reused "rcd" counter (ADR-0003; re-proposing hands the
 *   dropped groups' ids out again first, so an unchanged grouping leaves the Plan as it was). Its
 *   name "RCD n" takes the lowest free number; its rating is the rule set's (40 A) until the user
 *   sets it, which Locks the group. Poles follow the Meter.
 */

/** The numbers the RCD proposal reads (Project settings → Rules). */
export interface RcdRules {
  readonly maxCircuits: number;
  readonly ratingA: number;
  readonly rcboPerCircuit: boolean;
}

export function rcdRules(plan: Plan): RcdRules {
  return {
    maxCircuits: ruleNumber(plan, "maxCircuitsPerRcd"),
    ratingA: ruleNumber(plan, "rcdRatingA"),
    rcboPerCircuit: plan.ruleSet.rcboPerCircuit,
  };
}

/** The number in an RCD group's name: 2 for "RCD 2". */
const nameNumber = (g: RcdGroup): number => Number(/\d+$/.exec(g.name)?.[0] ?? Infinity);

/** RCD groups by name number, then id. */
const byNumber = (a: RcdGroup, b: RcdGroup) => nameNumber(a) - nameNumber(b) || compareIds(a.id, b.id);

/** An RCD's poles: 2P on a 1-phase Meter, 4P on a 3-phase one. */
export const rcdPoles = (meter: Pick<Meter, "phases">): 2 | 4 => (meter.phases === 3 ? 4 : 2);

/** How a Circuit counts for the lights/sockets rule: kitchen sockets and appliances fill by count. */
type RcdKind = "lights" | "sockets" | "count";

function rcdKind(plan: Plan, circuit: Circuit): RcdKind {
  const feeds = circuitSummary(plan, circuit.id)?.feeds;
  if (feeds === "lights") return "lights";
  if (feeds !== "sockets") return "count";
  const group = plan.circuitGroups.find((g) => g.id === circuit.groupId);
  return group?.roomTypes.includes("kitchen") === true ? "count" : "sockets";
}

function roomsOf(plan: Plan, circuit: Circuit): Set<string> {
  const rooms = new Set<string>();
  for (const id of circuit.deviceIds) {
    const spaceId = plan.devices.find((d) => d.id === id)?.spaceId;
    if (spaceId !== undefined) rooms.add(spaceId);
  }
  return rooms;
}

/** What the clash rule reads of a Circuit. */
interface Profile {
  readonly kind: RcdKind;
  readonly rooms: ReadonlySet<string>;
}

const profileOf = (plan: Plan, circuit: Circuit): Profile => ({
  kind: rcdKind(plan, circuit),
  rooms: roomsOf(plan, circuit),
});

function clash(a: Profile, b: Profile): boolean {
  const pair = (a.kind === "lights" && b.kind === "sockets") || (a.kind === "sockets" && b.kind === "lights");
  return pair && [...a.rooms].some((r) => b.rooms.has(r));
}

/**
 * Whether two Circuits may not share an RCD: a light Circuit and a socket Circuit with a room in
 * common (kitchen sockets and appliances clash with nothing). For #274's "Lights and sockets of
 * the same rooms share RCD n".
 */
export function rcdClash(plan: Plan, a: Circuit, b: Circuit): boolean {
  return clash(profileOf(plan, a), profileOf(plan, b));
}

/** A new RCD group named with the lowest number no group in `groups` has. */
function newGroup(groups: readonly RcdGroup[], id: string, meterId: MeterId, ratingA: number): RcdGroup {
  const used = new Set(groups.map(nameNumber));
  let n = 1;
  while (used.has(n)) n++;
  return { id, name: `RCD ${n}`, meterId, ratingA, locked: false };
}

/** The name a new RCD group would take: "RCD n" with the lowest number no group has. */
export const nextRcdName = (plan: Plan): string => newGroup(plan.rcdGroups, "", "main", 0).name;

/** A new, unlocked RCD group on a Meter (the user's "New RCD"), its id from `counters` (mutated). */
export const newRcdGroup = (plan: Plan, meterId: MeterId, counters: Record<string, number>): RcdGroup =>
  newGroup(plan.rcdGroups, nextId(counters, "rcd"), meterId, rcdRules(plan).ratingA);

/** The id prefix of a group proposed this run; it gets its real id once it survives. */
const DRAFT = "draft-rcd-";

/** Where a Circuit stands while the groups are proposed. */
interface Slot {
  rcd: Circuit["rcd"];
  group: string | undefined;
  /** Its 30 mA choice is Locked. */
  locked: boolean;
}

/**
 * The Circuits' 30 mA protection and the RCD groups. `plan.circuits` are the proposed Circuits
 * (Meters set) and `plan.rcdGroups` the groups so far; `order` is the Circuits' board order.
 * New groups take their ids from `counters` (mutated; by default a copy of the Plan's).
 * Returns the Circuits in `plan.circuits` order (an unchanged one as it is) and the groups by number.
 */
export function proposeRcdGroups(
  plan: Plan,
  order: readonly string[],
  {
    fresh = false,
    counters = { ...plan.counters },
  }: { fresh?: boolean; counters?: Record<string, number> } = {},
): { circuits: Circuit[]; rcdGroups: RcdGroup[] } {
  const rules = rcdRules(plan);
  const meters = new Map(plan.meters.map((m) => [m.id, m]));
  const known = new Map(plan.rcdGroups.filter((g) => meters.has(g.meterId)).map((g) => [g.id, g]));
  const valid = (c: Circuit) => c.rcdGroup !== undefined && known.get(c.rcdGroup)?.meterId === c.meterId;

  const slots = new Map<string, Slot>();
  for (const c of plan.circuits) {
    const locked = isLocked(c, "rcd");
    if (locked && (c.rcd !== "group" || valid(c)))
      slots.set(c.id, { rcd: c.rcd, group: c.rcd === "group" ? c.rcdGroup : undefined, locked });
    else if (rules.rcboPerCircuit) slots.set(c.id, { rcd: "rcbo", group: undefined, locked: false });
    else {
      const keep = !fresh && c.rcd === "group" && valid(c);
      slots.set(c.id, { rcd: "group", group: keep ? c.rcdGroup : undefined, locked: false });
    }
  }
  const referenced = new Set([...slots.values()].flatMap((s) => (s.group === undefined ? [] : [s.group])));
  const lockedRef = new Set(
    [...slots.values()].flatMap((s) => (s.locked && s.group !== undefined ? [s.group] : [])),
  );
  let drafts = 0;
  const draft = (meterId: MeterId) => newGroup(groups, `${DRAFT}${++drafts}`, meterId, rules.ratingA);
  let groups = [...known.values()]
    .filter((g) =>
      rules.rcboPerCircuit ? referenced.has(g.id) : fresh ? g.locked || lockedRef.has(g.id) : true,
    )
    .map((g) => (g.locked || g.ratingA === rules.ratingA ? g : { ...g, ratingA: rules.ratingA }));

  if (!rules.rcboPerCircuit) {
    const byId = new Map(plan.circuits.map((c) => [c.id, c]));
    const profiles = new Map<string, Profile>();
    const profile = (id: string) => {
      let p = profiles.get(id);
      if (p === undefined) profiles.set(id, (p = profileOf(plan, byId.get(id)!)));
      return p;
    };
    const ordered = [
      ...order.filter((id) => byId.has(id)),
      ...plan.circuits
        .filter((c) => !order.includes(c.id))
        .map((c) => c.id)
        .sort(compareIds),
    ];
    for (const meter of plan.meters) {
      const on = ordered.filter((id) => byId.get(id)!.meterId === meter.id && slots.get(id)!.rcd === "group");
      const minimum = on.length === 0 ? 0 : meter.id === "main" ? Math.min(2, on.length) : 1;
      const members = (g: RcdGroup) => on.filter((id) => slots.get(id)!.group === g.id);
      const ofMeter = () => groups.filter((g) => g.meterId === meter.id).sort(byNumber);
      const target = Math.max(minimum, Math.ceil(on.length / rules.maxCircuits));
      while (ofMeter().length < target) groups = [...groups, draft(meter.id)];
      for (const id of on) {
        const slot = slots.get(id)!;
        if (slot.group !== undefined) continue;
        const mine = profile(id);
        const allowed = ofMeter().filter((g) => {
          const ids = members(g);
          return ids.length < rules.maxCircuits && !ids.some((other) => clash(mine, profile(other)));
        });
        let pick: RcdGroup | undefined =
          mine.kind === "lights"
            ? allowed[0]
            : allowed.reduce<RcdGroup | undefined>(
                (best, g) => (best === undefined || members(g).length < members(best).length ? g : best),
                undefined,
              );
        if (pick === undefined) {
          pick = draft(meter.id);
          groups = [...groups, pick];
        }
        slot.group = pick.id;
      }
      // Empty unlocked groups go, the highest number first, while the Meter has more than it needs.
      for (const g of [...ofMeter()].reverse()) {
        if (ofMeter().length <= minimum) break;
        if (!g.locked && members(g).length === 0) groups = groups.filter((x) => x !== g);
      }
    }
  }

  // Real ids for the new groups that survived, in name order: the ids of the groups this run
  // dropped first (so re-proposing an unchanged grouping changes nothing), then new counter ids.
  const spare = [...known.values()]
    .filter((g) => !groups.some((x) => x.id === g.id))
    .map((g) => g.id)
    .sort(compareIds);
  const real = new Map<string, string>();
  groups = groups.sort(byNumber).map((g) => {
    if (!g.id.startsWith(DRAFT)) return g;
    const id = spare.shift() ?? nextId(counters, "rcd");
    real.set(g.id, id);
    return { ...g, id };
  });
  for (const slot of slots.values())
    if (slot.group !== undefined) slot.group = real.get(slot.group) ?? slot.group;

  const circuits = plan.circuits.map((c) => {
    const slot = slots.get(c.id)!;
    const lockedFields =
      slot.locked || !isLocked(c, "rcd") ? c.lockedFields : c.lockedFields.filter((f) => f !== "rcd");
    if (slot.rcd === c.rcd && slot.group === c.rcdGroup && lockedFields === c.lockedFields) return c;
    const { rcdGroup: _old, ...rest } = c;
    return {
      ...rest,
      rcd: slot.rcd,
      ...(slot.group === undefined ? {} : { rcdGroup: slot.group }),
      lockedFields,
    };
  });
  const previous = new Map(plan.rcdGroups.map((g) => [g.id, g]));
  const rcdGroups = groups.map((g) => {
    const before = previous.get(g.id);
    return before !== undefined && sameJson(before, g) ? before : g;
  });
  return { circuits, rcdGroups };
}

/**
 * The least-full RCD group of a Circuit's Meter that may take it (room left, no lights/sockets
 * clash with its Circuits), ties to the lower number; undefined when none may. Its own group does
 * not count. For #274's fix "Add to RCD n" (none: a new RCD, `setCircuitRcd` with "new").
 */
export function leastFullRcdGroup(plan: Plan, circuitId: string): RcdGroup | undefined {
  const circuit = plan.circuits.find((c) => c.id === circuitId);
  if (circuit === undefined) return undefined;
  const { maxCircuits } = rcdRules(plan);
  const mine = profileOf(plan, circuit);
  let best: { group: RcdGroup; n: number } | undefined;
  for (const group of plan.rcdGroups.filter((g) => g.meterId === circuit.meterId).sort(byNumber)) {
    const others = plan.circuits.filter(
      (c) => c.id !== circuitId && c.rcd === "group" && c.rcdGroup === group.id,
    );
    if (others.length >= maxCircuits || others.some((c) => clash(mine, profileOf(plan, c)))) continue;
    if (best === undefined || others.length < best.n) best = { group, n: others.length };
  }
  return best?.group;
}

/** One RCD on the board: its group and its Circuits in board order. */
export interface RcdBracket {
  readonly group: RcdGroup;
  readonly poles: 2 | 4;
  readonly circuitIds: readonly string[];
}

/**
 * One Meter's section of the main board, as the board strip and the BOM read it: the head end
 * (main switch 2P / 4P 40 A, SPD type 1+2, 1+1 / 3+1), its RCDs, and the Circuits with an RCBO or
 * no RCD. Circuit lists are in board order.
 */
export interface MeterBoard {
  readonly meter: Meter;
  readonly mainSwitch: { readonly ratingA: number; readonly poles: 2 | 4 };
  readonly spd: { readonly type: "T1+T2"; readonly poles: "1+1" | "3+1" };
  readonly rcds: readonly RcdBracket[];
  readonly rcbo: readonly string[];
  readonly noRcd: readonly string[];
  readonly circuitIds: readonly string[];
}

/** A Meter's main switch rating (PRD #256 story 55). */
export const MAIN_SWITCH_RATING_A = 40;

const boardCache = new WeakMap<Plan, readonly MeterBoard[]>();

/** Every Meter's board section, in the Plan's Meter order. Derived, never saved; cached per Plan. */
export function boardProtection(plan: Plan): readonly MeterBoard[] {
  const known = boardCache.get(plan);
  if (known !== undefined) return known;
  const order = boardOrder(plan);
  const result = plan.meters.map((meter): MeterBoard => {
    const on = order.filter((c) => c.meterId === meter.id);
    return {
      meter,
      mainSwitch: { ratingA: MAIN_SWITCH_RATING_A, poles: rcdPoles(meter) },
      spd: { type: "T1+T2", poles: meter.phases === 3 ? "3+1" : "1+1" },
      rcds: plan.rcdGroups
        .filter((g) => g.meterId === meter.id)
        .sort(byNumber)
        .map((group) => ({
          group,
          poles: rcdPoles(meter),
          circuitIds: on.filter((c) => c.rcd === "group" && c.rcdGroup === group.id).map((c) => c.id),
        })),
      rcbo: on.filter((c) => c.rcd === "rcbo").map((c) => c.id),
      noRcd: on.filter((c) => c.rcd === "none").map((c) => c.id),
      circuitIds: on.map((c) => c.id),
    };
  });
  boardCache.set(plan, result);
  return result;
}
