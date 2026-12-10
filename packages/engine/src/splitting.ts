import { deviceLoad, loadLimitW, sumLoads, type DeviceLoad, type LoadRules } from "./circuit-load.ts";
import { compareIds } from "./ids.ts";
import type { Circuit, CircuitGroup, Plan } from "./schema.ts";
import { groupWalk, type WalkRoom } from "./wiring.ts";

/*
 * Circuit splitting (PRD #256 stories 41–49, grilling #229): which of a Circuit group's proposed
 * Circuits each of its devices goes on. topology.ts runs it per group before the wiring.
 *
 * - Limits: a sockets Circuit over the Outlet limit, or any Circuit over A × V × the load margin
 *   (circuit-load.ts). Locked devices count toward the Circuit they are locked to.
 * - A fresh split walks the group's rooms in Feeder / Hub link order from the board (wiring.ts
 *   `groupWalk`) and fills a Circuit until the next room won't fit; that room starts the next. A room
 *   over the limit on its own is split along its chain order. Proposed Circuits are filled in id
 *   order, then new ones are made; one left empty is dropped by the topology.
 * - Sticky: devices stay on their proposed Circuit; a new device joins its room's Circuit (the last
 *   in chain order in a split room); a room new to the group joins the nearest Circuit in walk order
 *   with room left, and when none has the group splits afresh. A Circuit over a limit splits on its
 *   own: it keeps its rooms from the board out while they fit, the rest go on new Circuits, and the
 *   group's other Circuits stay as they are (Circuits never merge by themselves). Re-optimize
 *   (`fresh`) always splits the group afresh.
 * - Never filled: Circuits the user added. Never split: a Circuit with a Locked wiring order keeps
 *   every device on it, and its room's new devices join it; going over raises a Warning instead.
 *   A fresh split also keeps a Circuit whose cable has a Waypoint as it is, so the Waypoint keeps
 *   its cable (Re-optimize keeps Waypoints).
 * - A Locked Switched output's lights stay on one Circuit: the one a light of it is locked to, else
 *   the lowest-numbered of theirs.
 */

export interface SplitGroup {
  readonly plan: Plan;
  readonly group: CircuitGroup;
  readonly rules: LoadRules;
  /** The group's devices free to move: unlocked, switches aside (they follow their lights). */
  readonly deviceIds: readonly string[];
  /** The devices locked to a Circuit. */
  readonly lockedOn: (circuitId: string) => readonly string[];
  /** A new proposed Circuit of the group (its id issued). */
  readonly newCircuit: () => Circuit;
  /** Split from scratch (Re-optimize), not stickily. */
  readonly fresh: boolean;
}

export interface Split {
  /** Each free device's Circuit. */
  readonly circuitOf: ReadonlyMap<string, string>;
  /** The Circuits it made, in id order. */
  readonly created: readonly Circuit[];
}

export function splitGroup(input: SplitGroup): Split {
  const { plan, group, rules, lockedOn } = input;
  const devices = new Map(plan.devices.map((d) => [d.id, d]));
  const loads = new Map<string, DeviceLoad>();
  const loadOf = (id: string) => {
    let load = loads.get(id);
    if (load === undefined) loads.set(id, (load = deviceLoad(plan, devices.get(id)!)));
    return load;
  };
  const factor = rules.diversity[group.kind];
  const maxOutlets = group.kind === "sockets" ? rules.maxOutlets : Infinity;
  const limitW = loadLimitW(rules, group.breaker.ratingA, 1);
  const free = [...input.deviceIds].sort(compareIds);
  const freeSet = new Set(free);

  const proposed = plan.circuits
    .filter((c) => c.groupId === group.id && c.user !== true)
    .sort((a, b) => compareIds(a.id, b.id));
  const created: Circuit[] = [];
  const members = new Map<string, string[]>();
  const on = (c: Circuit) => members.get(c.id) ?? [];
  const put = (c: Circuit, ids: readonly string[]) => members.set(c.id, [...on(c), ...ids]);
  const all = (c: Circuit) => [...lockedOn(c.id), ...on(c)];
  const fits = (c: Circuit, extra: readonly string[] = []) => {
    const sum = sumLoads([...all(c), ...extra].map(loadOf), factor);
    return sum.outlets <= maxOutlets && sum.assessedLoadW <= limitW;
  };
  const ordered = (c: Circuit) => c.lockedOrder !== undefined;
  const withWaypoint = new Set(
    plan.waypoints.flatMap((w) => plan.cables.filter((c) => c.id === w.cableId).map((c) => c.circuitId)),
  );
  /** Kept as it is by a fresh split. */
  const held = (c: Circuit) => ordered(c) || withWaypoint.has(c.id);

  let walk: WalkRoom[] | undefined;
  const walkOf = () =>
    (walk ??= groupWalk(
      plan,
      [...new Set([...free, ...proposed.flatMap((c) => lockedOn(c.id))])],
      group.crossSectionMm2,
    ));

  const empty = (c: Circuit) => all(c).length === 0;
  const make = () => {
    const made = input.newCircuit();
    created.push(made);
    return made;
  };
  /**
   * Fills Circuits from `next` room by room: the next room that won't fit starts the next Circuit,
   * and a room over the limit on its own is split along its chain order.
   */
  const fill = (rooms: readonly (readonly string[])[], next: () => Circuit) => {
    let cur: Circuit | undefined;
    for (const here of rooms) {
      if (here.length === 0) continue;
      cur ??= next();
      if (!fits(cur, here) && !empty(cur)) cur = next();
      if (fits(cur, here)) {
        put(cur, here);
        continue;
      }
      for (const id of here) {
        if (!fits(cur, [id]) && !empty(cur)) cur = next();
        put(cur, [id]);
      }
    }
  };
  /** The walk's rooms, each cut down to `ids`. */
  const roomsWith = (ids: ReadonlySet<string>) =>
    walkOf().map((room) => room.deviceIds.filter((id) => ids.has(id)));

  const current = new Map<string, string>();
  for (const c of plan.circuits) for (const id of c.deviceIds) if (freeSet.has(id)) current.set(id, c.id);
  const byId = new Map(proposed.map((c) => [c.id, c]));

  /** The sticky split, or false when the group must split afresh. */
  const sticky = (): boolean => {
    if (proposed.length === 0) return false;
    const newcomers = new Set<string>();
    for (const id of free) {
      const c = byId.get(current.get(id) ?? "");
      if (c === undefined) newcomers.add(id);
      else put(c, [id]);
    }
    const roomOf = new Map<string, number>();
    const rooms = () => {
      const walk = walkOf();
      if (roomOf.size === 0) walk.forEach((room, i) => room.deviceIds.forEach((id) => roomOf.set(id, i)));
      return walk;
    };
    const roomsOf = (c: Circuit) => all(c).flatMap((id) => (roomOf.has(id) ? [roomOf.get(id)!] : []));
    /** The nearest Circuit in walk order to room `i` with room left for `ids`. */
    const nearest = (i: number, ids: readonly string[]) =>
      proposed
        .filter((c) => !ordered(c))
        .map((c) => ({ c, d: Math.min(...roomsOf(c).map((j) => Math.abs(i - j))) }))
        .sort((a, b) => a.d - b.d || compareIds(a.c.id, b.c.id))
        .find(({ c }) => fits(c, ids))?.c;

    if (newcomers.size > 0) {
      const circuitAt = (id: string) => proposed.find((c) => all(c).includes(id));
      for (const [i, room] of rooms().entries()) {
        const fresh = room.deviceIds.filter((id) => newcomers.has(id));
        if (fresh.length === 0) continue;
        // The room's Circuit: the one of its last device in chain order that has one.
        const last = room.deviceIds.filter((id) => !newcomers.has(id) && circuitAt(id) !== undefined).at(-1);
        if (last !== undefined && room.boxId !== null) {
          put(circuitAt(last)!, fresh);
          continue;
        }
        const target = nearest(i, fresh);
        if (target === undefined) return false;
        put(target, fresh);
      }
    }
    keepOutputsTogether();

    // A Circuit over a limit splits on its own: it keeps its rooms from the board out while they fit
    // (the head of its chain when its first room alone is over); each room after joins the nearest
    // Circuit with room left, and once one fits on none, the rest fill new Circuits.
    for (const c of proposed) {
      if (ordered(c) || on(c).length === 0 || fits(c)) continue;
      const mine = new Set(on(c));
      members.set(c.id, []);
      const spilled: [number, string[]][] = [];
      for (const [i, room] of rooms().entries()) {
        const here = room.deviceIds.filter((id) => mine.has(id));
        if (here.length === 0) continue;
        if (spilled.length === 0 && fits(c, here)) {
          put(c, here);
          continue;
        }
        if (spilled.length === 0 && empty(c)) {
          const head: string[] = [];
          for (const id of here) {
            if (head.length > 0 && !fits(c, [...head, id])) break;
            head.push(id);
          }
          put(c, head);
          if (head.length < here.length) spilled.push([i, here.slice(head.length)]);
        } else spilled.push([i, here]);
      }
      const rest: string[][] = [];
      for (const [i, ids] of spilled) {
        const target = rest.length === 0 ? nearest(i, ids) : undefined;
        if (target !== undefined) put(target, ids);
        else rest.push(ids);
      }
      fill(rest, make);
    }
    keepOutputsTogether();
    return true;
  };

  const fresh = () => {
    members.clear();
    // A Circuit with a Locked order, or a Waypoint on a cable, keeps what is on it.
    for (const id of free) {
      const c = byId.get(current.get(id) ?? "");
      if (c !== undefined && held(c)) put(c, [id]);
    }
    const kept = new Set([...members.values()].flat());
    const queue = proposed.filter((c) => !held(c));
    fill(roomsWith(new Set(free.filter((id) => !kept.has(id)))), () => queue.shift() ?? make());
    keepOutputsTogether();
  };

  function keepOutputsTogether() {
    const circuits = [...proposed, ...created];
    const where = (id: string) => circuits.find((c) => all(c).includes(id));
    for (const output of [...plan.switchedOutputs].sort((a, b) => compareIds(a.id, b.id))) {
      if (!output.locked) continue;
      const lights = output.lightIds.filter((id) => where(id) !== undefined);
      const lockedLight = lights.find((id) => !freeSet.has(id));
      const target =
        lockedLight !== undefined
          ? where(lockedLight)!
          : lights.map((id) => where(id)!).sort((a, b) => compareIds(a.id, b.id))[0];
      if (target === undefined) continue;
      for (const id of lights) {
        const c = where(id)!;
        if (c === target || !freeSet.has(id)) continue;
        members.set(
          c.id,
          on(c).filter((x) => x !== id),
        );
        put(target, [id]);
      }
    }
  }

  if (input.fresh || !sticky()) fresh();
  const circuitOf = new Map<string, string>();
  for (const [circuitId, ids] of members) for (const id of ids) circuitOf.set(id, circuitId);
  return { circuitOf, created };
}
