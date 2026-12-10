import { loadRules } from "./circuit-load.ts";
import { SOCKETS } from "./defaults.ts";
import { compareIds, nextId } from "./ids.ts";
import { proposeProtection } from "./protection.ts";
import { proposeRcdGroups } from "./rcd-groups.ts";
import { removeObjects } from "./references.ts";
import type { Circuit, CircuitGroup, MeterId, Plan } from "./schema.ts";
import { splitGroup } from "./splitting.ts";
import { proposeSwitchedOutputs, withOutputCircuits } from "./switch-links.ts";
import { sameJson } from "./same-json.ts";
import { proposeWiring } from "./wiring.ts";

/*
 * Cable topology (Milestone 4, spec "Wiring model"): one pure function proposes the accepted-tier
 * wiring from the Plan, and `withTopology` writes the proposal into the Plan inside every edit.
 * It never overrides a Lock.
 */

/** What a Circuit feeds: its Circuit group's kind, or one dedicated device (direct: one cable from the board). */
export type CircuitFeeds = "lights" | "sockets" | "dedicated" | "direct";

/** A Circuit that feeds one device of its own: a dedicated one, or a direct-wired appliance. */
export const feedsOneDevice = (feeds: CircuitFeeds | undefined): boolean =>
  feeds === "dedicated" || feeds === "direct";

/**
 * A new, empty Circuit on the main Meter: no devices, nothing Locked, in its RCD group. `user`
 * marks one the user added.
 */
export function newCircuit(
  id: string,
  fields: {
    name?: string;
    user?: true;
    groupId?: string;
    breaker: Circuit["breaker"];
    crossSectionMm2: number;
  },
): Circuit {
  const { name, user, groupId, breaker, crossSectionMm2 } = fields;
  return {
    id,
    label: "",
    ...(name !== undefined ? { name } : {}),
    ...(user !== undefined ? { user } : {}),
    ...(groupId !== undefined ? { groupId } : {}),
    meterId: "main",
    breaker: structuredClone(breaker),
    crossSectionMm2,
    rcd: "group",
    deviceIds: [],
    lockedDeviceIds: [],
    lockedFields: [],
    starWiring: false,
  };
}

/** The topology the tool proposes for a Plan. */
export interface Topology {
  /** In id order, labelled L1…, S1…, D1… in board order (see `boardOrder`). */
  readonly circuits: Circuit[];
  /** The Plan's counters, raised for the Circuits it adds. */
  readonly counters: Plan["counters"];
  /** The Plan's boxes: the proposed Room junction boxes (in id order) after every other box (wiring.ts). */
  readonly boxes: Plan["boxes"];
  /** Feeders, Hub links, chain hops, switch cables and Direct connections, by kind and endpoints (wiring.ts). */
  readonly cables: Plan["cables"];
  /** Switch links: the locked outputs, plus gang 1 of each switch to its room's lights (switch-links.ts). */
  readonly switchedOutputs: Plan["switchedOutputs"];
  /** The RCD groups, by number (rcd-groups.ts). */
  readonly rcdGroups: Plan["rcdGroups"];
}

type Device = Plan["devices"][number];
type DeviceType = Plan["catalog"]["deviceTypes"][number];

/** A new dedicated Circuit starts as for sockets; protection.ts sizes it by its load. */
const DEDICATED_RATING_A = SOCKETS.breaker.ratingA;
const DEDICATED_CROSS_SECTION_MM2 = SOCKETS.crossSectionMm2;

const LABEL_PREFIX: Record<CircuitFeeds, string> = { lights: "L", sockets: "S", dedicated: "D", direct: "D" };

function typeOf(plan: Plan, device: Device | undefined): DeviceType | undefined {
  return device === undefined ? undefined : plan.catalog.deviceTypes.find((t) => t.id === device.type);
}

/** A device on its own Circuit: dedicated, or direct (every Direct connection is a Dedicated circuit). */
function dedicatedFeeds(device: Device, type: DeviceType): "dedicated" | "direct" | undefined {
  const direct = device.direct ?? type.direct;
  if (direct) return "direct";
  return (device.dedicated ?? type.dedicated) ? "dedicated" : undefined;
}

/** The Circuit group a device joins: the first of its kind that covers its Space's room type. */
function groupOf(plan: Plan, device: Device, type: DeviceType): CircuitGroup | undefined {
  const kind = type.kind === "light" || type.kind === "switch" ? "lights" : "sockets";
  const roomType = plan.spaces.find((s) => s.id === device.spaceId)?.roomType;
  if (roomType === undefined) return undefined;
  return plan.circuitGroups.find((g) => g.kind === kind && g.roomTypes.includes(roomType));
}

/** Options of a proposal. */
export interface TopologyOptions {
  /**
   * Split every Circuit group again from scratch and redo every unlocked phase (Re-optimize),
   * instead of stickily.
   */
  readonly resplit?: boolean;
  /** Propose every unlocked RCD group again ("Re-propose RCD groups"); `resplit` does it too. */
  readonly reproposeRcds?: boolean;
  /** Redo the unlocked phases of this Meter ("Rebalance phases"); `resplit` does every Meter's. */
  readonly rebalanceMeter?: MeterId;
}

/**
 * Propose the Plan's Circuits: each Circuit group's devices split over one or more Circuits by the
 * Outlet limit and the assessed load (splitting.ts), and one Circuit per dedicated device. A device
 * locked to a Circuit (`lockedDeviceIds`) stays there. A switch follows the Circuit of the lights it
 * turns on. The main board is on no Circuit. A device no group covers stays on the Circuit it is
 * on, or is left off every Circuit.
 *
 * A Circuit keeps its id, its Locked devices and its Locked order; a group's proposed Circuits take
 * its breaker and Cross-section. A proposed Circuit is dropped once it has no devices, no Locked
 * devices and no Locked order, whatever protection fields it has Locked; a Circuit the user added
 * stays.
 */
export function proposeTopology(plan: Plan, options: TopologyOptions = {}): Topology {
  const counters = { ...plan.counters };
  // Where each device goes: its locked Circuit, its own Circuit, or its group's split.
  const lockedTo = new Map<string, string>();
  for (const circuit of plan.circuits)
    for (const id of circuit.lockedDeviceIds) if (!lockedTo.has(id)) lockedTo.set(id, circuit.id);
  const dedicatedOf = new Map<string, Circuit>();
  for (const circuit of plan.circuits)
    if (circuit.groupId === undefined && circuit.deviceIds.length === 1)
      dedicatedOf.set(circuit.deviceIds[0]!, circuit);

  const members = new Map<string, string[]>();
  const fresh: Circuit[] = [];
  const add = (circuitId: string, deviceId: string) =>
    members.set(circuitId, [...(members.get(circuitId) ?? []), deviceId]);
  const existing = new Set(plan.circuits.map((c) => c.id));
  const newGroupCircuit = (group: CircuitGroup): Circuit =>
    newCircuit(nextId(counters, "circuit"), {
      groupId: group.id,
      breaker: group.breaker,
      crossSectionMm2: group.crossSectionMm2,
    });

  /** The group's devices to split, by group id. */
  const toSplit = new Map<string, string[]>();
  /** Put an unlocked device on its own Circuit, or in its group's split. */
  const place = (device: Device, type: DeviceType) => {
    if (dedicatedFeeds(device, type) !== undefined) {
      const circuit =
        dedicatedOf.get(device.id) ??
        newCircuit(nextId(counters, "circuit"), {
          breaker: { curve: "B", ratingA: DEDICATED_RATING_A, poles: type.phases },
          crossSectionMm2: DEDICATED_CROSS_SECTION_MM2,
        });
      if (!existing.has(circuit.id)) fresh.push(circuit);
      add(circuit.id, device.id);
      return;
    }
    const group = groupOf(plan, device, type);
    if (group === undefined) {
      // No group covers it: the tool knows no better Circuit, so it stays where it is, if anywhere.
      const current = plan.circuits.find((c) => c.deviceIds.includes(device.id));
      if (current !== undefined) add(current.id, device.id);
      return;
    }
    toSplit.set(group.id, [...(toSplit.get(group.id) ?? []), device.id]);
  };
  // Switches wait for the lights' Circuits: a switch follows the Circuit of the lights it turns on.
  const switches: { device: Device; type: DeviceType }[] = [];
  for (const device of [...plan.devices].sort((a, b) => compareIds(a.id, b.id))) {
    const type = typeOf(plan, device);
    if (type === undefined || type.kind === "board") continue;
    const locked = lockedTo.get(device.id);
    if (locked !== undefined) add(locked, device.id);
    else if (type.kind === "switch") switches.push({ device, type });
    else place(device, type);
  }
  // Each group's split, in the Circuit group table's order (new Circuits take ids in that order).
  const rules = loadRules(plan);
  const lockedOn = new Map<string, string[]>();
  for (const [deviceId, circuitId] of lockedTo)
    lockedOn.set(circuitId, [...(lockedOn.get(circuitId) ?? []), deviceId]);
  for (const group of plan.circuitGroups) {
    const deviceIds = toSplit.get(group.id);
    if (deviceIds === undefined) continue;
    const { circuitOf, created } = splitGroup({
      plan,
      group,
      rules,
      deviceIds,
      lockedOn: (id) => lockedOn.get(id) ?? [],
      newCircuit: () => newGroupCircuit(group),
      fresh: options.resplit === true,
    });
    fresh.push(...created);
    for (const [deviceId, circuitId] of circuitOf) add(circuitId, deviceId);
  }
  const circuitOf = new Map<string, string>();
  const note = () => {
    for (const [circuitId, ids] of members) for (const id of ids) circuitOf.set(id, circuitId);
  };
  note();
  const outputs = proposeSwitchedOutputs(plan, counters);
  for (const { device, type } of switches) {
    const lit = outputs.find(
      (o) => o.switches.some((s) => s.deviceId === device.id) && o.lightIds.some((id) => circuitOf.has(id)),
    );
    const circuitId =
      lit === undefined ? undefined : circuitOf.get(lit.lightIds.find((id) => circuitOf.has(id))!);
    if (circuitId !== undefined) add(circuitId, device.id);
    else placeSwitch(device, type);
  }
  /** A switch with no lit Circuit: its group's Circuit in its room, else the group's first. */
  function placeSwitch(device: Device, type: DeviceType) {
    const group = groupOf(plan, device, type);
    if (group === undefined) return place(device, type);
    const ofGroup = [...plan.circuits, ...fresh]
      .filter((c) => c.groupId === group.id && c.user !== true)
      .sort((a, b) => compareIds(a.id, b.id));
    const inRoom = ofGroup.find((c) =>
      (members.get(c.id) ?? []).some(
        (id) => plan.devices.find((d) => d.id === id)?.spaceId === device.spaceId,
      ),
    );
    let circuit = inRoom ?? ofGroup.find((c) => (members.get(c.id) ?? []).length > 0) ?? ofGroup[0];
    if (circuit === undefined) {
      circuit = newGroupCircuit(group);
      fresh.push(circuit);
    }
    add(circuit.id, device.id);
  }
  note();

  const planOrder = new Map(plan.devices.map((d, i) => [d.id, i]));
  const split = [...plan.circuits, ...fresh].flatMap((circuit): Circuit[] => {
    const deviceIds = (members.get(circuit.id) ?? []).sort((x, y) => planOrder.get(x)! - planOrder.get(y)!);
    // Locked protection fields don't keep an emptied Circuit (story 44): only Locked devices or order.
    const locked = circuit.lockedDeviceIds.length > 0 || circuit.lockedOrder !== undefined;
    if (deviceIds.length === 0 && !locked && circuit.user !== true) return [];
    return [sameJson(deviceIds, circuit.deviceIds) ? circuit : { ...circuit, deviceIds }];
  });
  // Meter, breaker, Cross-section and phase (protection.ts).
  const sized = proposeProtection(plan, split, {
    rebalance: options.resplit === true || (options.rebalanceMeter ?? false),
  });
  // 30 mA: RCD groups or RCBOs (rcd-groups.ts).
  const { circuits: kept, rcdGroups } = proposeRcdGroups(
    { ...plan, circuits: sized },
    inBoardOrder(plan, sized).map((c) => c.id),
    { fresh: options.resplit === true || options.reproposeRcds === true, counters },
  );

  // Labels in board order: L1…, S1…, D1… (dedicated and direct share D). The Plan keeps
  // Circuits in id order, as a saved plan does.
  const labels = new Map<string, string>();
  const used = new Map<string, number>();
  for (const circuit of inBoardOrder(plan, kept)) {
    const prefix = LABEL_PREFIX[feedsOf(plan, circuit)];
    const n = (used.get(prefix) ?? 0) + 1;
    used.set(prefix, n);
    labels.set(circuit.id, `${prefix}${n}`);
  }
  const circuits = kept
    .map((circuit) => {
      const label = labels.get(circuit.id)!;
      return circuit.label === label ? circuit : { ...circuit, label };
    })
    .sort((a, b) => compareIds(a.id, b.id));
  const switchedOutputs = withOutputCircuits(
    plan,
    outputs,
    (id) => circuitOf.get(id),
    new Set(circuits.map((c) => c.id)),
  );
  const proposed = { ...plan, circuits, counters, switchedOutputs };
  const { boxes, cables } = proposeWiring(proposed, (id) => circuitSummary(proposed, id));
  return { circuits, counters, boxes, cables, switchedOutputs, rcdGroups };
}

/**
 * Circuits in board order: the lights groups' Circuits, then the sockets groups', each in the
 * Circuit group table's order, then the dedicated Circuits by device.
 */
function inBoardOrder(plan: Plan, circuits: readonly Circuit[]): Circuit[] {
  const groupIndex = new Map(plan.circuitGroups.map((g, i) => [g.id, i]));
  const rank = (c: Circuit): [number, number, string] => {
    if (c.groupId === undefined) return [2, 0, c.deviceIds[0] ?? ""];
    const group = plan.circuitGroups.find((g) => g.id === c.groupId);
    return [group?.kind === "lights" ? 0 : 1, groupIndex.get(c.groupId) ?? Infinity, ""];
  };
  return [...circuits].sort((a, b) => {
    const [ka, ga, da] = rank(a);
    const [kb, gb, db] = rank(b);
    return ka - kb || ga - gb || compareIds(da, db) || compareIds(a.id, b.id);
  });
}

/** The Plan's Circuits in board order (L1…, S1…, D1…), as the Circuits tab and legend list them. */
export function boardOrder(plan: Plan): Circuit[] {
  return inBoardOrder(plan, plan.circuits);
}

/**
 * A Circuit of a Circuit group feeds that group's kind. One with no group feeds its one dedicated
 * device; otherwise (its group was deleted) it feeds lights when all its devices are lights and
 * switches, else sockets.
 */
function feedsOf(plan: Plan, circuit: Circuit): CircuitFeeds {
  const group = plan.circuitGroups.find((g) => g.id === circuit.groupId);
  if (group !== undefined) return group.kind;
  const devices = circuit.deviceIds.flatMap((id) => {
    const device = plan.devices.find((d) => d.id === id);
    const type = typeOf(plan, device);
    return device === undefined || type === undefined ? [] : [{ device, type }];
  });
  if (devices.length === 1) {
    const feeds = dedicatedFeeds(devices[0]!.device, devices[0]!.type);
    if (feeds !== undefined) return feeds;
  }
  if (devices.length === 0) return circuit.groupId === undefined ? "dedicated" : "sockets";
  return devices.every((d) => d.type.kind === "light" || d.type.kind === "switch") ? "lights" : "sockets";
}

const sameList = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((x, i) => sameJson(x, b[i]));

/**
 * The Plan with the proposed topology in its accepted tier. A dropped Circuit takes what hangs off
 * it (its Switched outputs, Cables and their Routes), a dropped box its Cables and its place in a
 * locked order, and a dropped Cable its Route. Every part that did not change is shared, and an
 * unchanged proposal returns the Plan itself. `applyEdit` runs it after every edit.
 */
export function withTopology(plan: Plan, options: TopologyOptions = {}): Plan {
  const proposal = proposeTopology(plan, options);
  if (
    sameList(proposal.circuits, plan.circuits) &&
    sameList(proposal.boxes, plan.boxes) &&
    sameList(proposal.cables, plan.cables) &&
    sameList(proposal.switchedOutputs, plan.switchedOutputs) &&
    sameList(proposal.rcdGroups, plan.rcdGroups)
  )
    return plan;
  const gone = <T extends { id: string }>(before: readonly T[], after: readonly T[]) => {
    const kept = new Set(after.map((x) => x.id));
    return before.filter((x) => !kept.has(x.id)).map((x) => x.id);
  };
  const droppedCircuits = gone(plan.circuits, proposal.circuits);
  let next = droppedCircuits.length === 0 ? plan : removeObjects(plan, "circuits", droppedCircuits);
  const raised = Object.keys(proposal.counters).some((k) => proposal.counters[k] !== plan.counters[k]);
  next = {
    ...next,
    counters: raised ? proposal.counters : plan.counters,
    circuits: sameList(proposal.circuits, plan.circuits) ? plan.circuits : proposal.circuits,
    rcdGroups: sameList(proposal.rcdGroups, plan.rcdGroups) ? plan.rcdGroups : proposal.rcdGroups,
  };
  const droppedBoxes = gone(next.boxes, proposal.boxes);
  if (droppedBoxes.length > 0) next = removeObjects(next, "boxes", droppedBoxes);
  const droppedCables = gone(next.cables, proposal.cables);
  if (droppedCables.length > 0) next = removeObjects(next, "cables", droppedCables);
  return {
    ...next,
    boxes: sameList(proposal.boxes, plan.boxes) ? plan.boxes : proposal.boxes,
    cables: sameList(proposal.cables, plan.cables) ? plan.cables : proposal.cables,
    switchedOutputs: sameList(proposal.switchedOutputs, plan.switchedOutputs)
      ? plan.switchedOutputs
      : proposal.switchedOutputs,
  };
}

/** The devices on no Circuit, the main board aside: the Circuits tab's "Not on a circuit". */
export function devicesNotOnACircuit(plan: Plan): Device[] {
  const on = new Set(plan.circuits.flatMap((c) => c.deviceIds));
  return plan.devices.filter((d) => !on.has(d.id) && typeOf(plan, d)?.kind !== "board");
}

/** What the UI shows about a Circuit, worked out from the Plan. */
export interface CircuitSummary {
  readonly feeds: CircuitFeeds;
  /** The Circuit group's name, or the dedicated device's catalog type name. */
  readonly name: string;
  readonly crossSectionMm2: number;
  /** 3 for a Circuit that feeds a 3-phase device (a 5-core cable). */
  readonly phases: 1 | 3;
}

/** A Circuit's feeds, name, cross-section and phases; undefined when there is no such Circuit. */
export function circuitSummary(plan: Plan, circuitId: string): CircuitSummary | undefined {
  const circuit = plan.circuits.find((c) => c.id === circuitId);
  if (circuit === undefined) return undefined;
  const feeds = feedsOf(plan, circuit);
  const types = circuit.deviceIds.map((id) =>
    typeOf(
      plan,
      plan.devices.find((d) => d.id === id),
    ),
  );
  const phases = types.some((t) => t?.phases === 3) ? 3 : 1;
  const group = plan.circuitGroups.find((g) => g.id === circuit.groupId);
  const name =
    circuit.name ??
    (circuit.groupId !== undefined ? groupName(plan, circuit, group) : types[0]?.name) ??
    circuit.label;
  return { feeds, name, crossSectionMm2: circuit.crossSectionMm2, phases };
}

/**
 * The name a Circuit of a group shows with no name of its own: the group's, numbered "(1)", "(2)"…
 * in board order when two or more of its Circuits go by it.
 */
function groupName(plan: Plan, circuit: Circuit, group: CircuitGroup | undefined): string | undefined {
  if (group === undefined) return undefined;
  const unnamed = plan.circuits
    .filter((c) => c.groupId === group.id && c.name === undefined)
    .sort((a, b) => compareIds(a.id, b.id));
  return unnamed.length < 2 ? group.name : `${group.name} (${unnamed.indexOf(circuit) + 1})`;
}

/**
 * Where the tool would put each device with no Locks: the Circuit it would join if every device
 * Lock were cleared. The Circuit edit dialog uses it to say where an unticked device goes.
 */
export function suggestedCircuits(plan: Plan): Map<string, string> {
  const cleared = {
    ...plan,
    circuits: plan.circuits.map((c) => (c.lockedDeviceIds.length === 0 ? c : { ...c, lockedDeviceIds: [] })),
  };
  const suggested = new Map<string, string>();
  for (const circuit of proposeTopology(cleared).circuits)
    for (const id of circuit.deviceIds) suggested.set(id, circuit.id);
  return suggested;
}

/** Which kind of Circuit a device goes on (lights and switches: lights; the rest: sockets); null for the main board. */
export function feedsOfDevice(plan: Plan, device: Device): "lights" | "sockets" | null {
  const type = typeOf(plan, device);
  if (type === undefined || type.kind === "board") return null;
  return type.kind === "light" || type.kind === "switch" ? "lights" : "sockets";
}
