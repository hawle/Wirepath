import { nextId } from "../ids.ts";
import { removeObjects } from "../references.ts";
import { Breaker, type Circuit, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { circuitSummary, feedsOfDevice, withTopology } from "../topology.ts";
import { EditError, type EditHandlers } from "./common.ts";

/*
 * The user's changes to Circuits (PRD #172 stories 12-13). A device the user moves is locked to its
 * new Circuit; the topology (run by `applyEdit` after each of these) keeps it there and still
 * puts new devices on the group's first Circuit.
 */

type Kind = "lights" | "sockets";

function requireCircuit(plan: Plan, id: string): Circuit {
  const circuit = plan.circuits.find((c) => c.id === id);
  if (circuit === undefined) throw new EditError(`Circuit ${id} does not exist`);
  return circuit;
}

function kindOfDevice(plan: Plan, deviceId: string): Kind {
  const device = plan.devices.find((d) => d.id === deviceId);
  if (device === undefined) throw new EditError(`device ${deviceId} does not exist`);
  const kind = feedsOfDevice(plan, device);
  if (kind === null) throw new EditError("the main board is on no Circuit");
  return kind;
}

/** Move the devices to the Circuit and pin them there; refuse a Circuit of another kind. */
function moveTo(plan: Plan, circuitId: string, deviceIds: readonly string[]): Plan {
  requireCircuit(plan, circuitId);
  const feeds = circuitSummary(plan, circuitId)!.feeds;
  if (feeds !== "lights" && feeds !== "sockets")
    throw new EditError("a dedicated Circuit serves one appliance only");
  for (const id of deviceIds) {
    if (kindOfDevice(plan, id) !== feeds) throw new EditError(`device ${id} cannot go on a ${feeds} Circuit`);
  }
  const moving = new Set(deviceIds);
  const touches = (c: Circuit) =>
    c.deviceIds.some((id) => moving.has(id)) || c.lockedDeviceIds.some((id) => moving.has(id));
  return {
    ...plan,
    circuits: plan.circuits.map((c) => {
      const kept = c.deviceIds.filter((id) => !moving.has(id));
      const locked = c.lockedDeviceIds.filter((id) => !moving.has(id));
      if (c.id === circuitId)
        return { ...c, deviceIds: [...kept, ...deviceIds], lockedDeviceIds: [...locked, ...deviceIds] };
      return touches(c) ? { ...c, deviceIds: kept, lockedDeviceIds: locked } : c;
    }),
  };
}

export const circuitEdits = {
  /**
   * Add a Circuit of a kind, in the first Circuit group of that kind (or `groupId`), with the
   * group's breaker. `deviceIds` move onto it and are locked.
   */
  addCircuit(
    plan: Plan,
    {
      kind,
      name,
      groupId,
      deviceIds = [],
    }: { kind: Kind; name?: string; groupId?: string; deviceIds?: string[] },
  ): Plan {
    // Unless told, the group of the first device's current Circuit, else the first group of the kind.
    const from = plan.circuits.find((c) => deviceIds[0] !== undefined && c.deviceIds.includes(deviceIds[0]));
    const wanted = groupId ?? from?.groupId;
    const group =
      plan.circuitGroups.find((g) => g.id === wanted && g.kind === kind) ??
      plan.circuitGroups.find((g) => g.kind === kind);
    if (group === undefined) throw new EditError(`no Circuit group for a ${kind} Circuit`);
    const counters = { ...plan.counters };
    const circuit: Circuit = {
      id: nextId(counters, "circuit"),
      label: "",
      ...(name !== undefined && name.trim() !== "" ? { name: name.trim() } : {}),
      user: true,
      groupId: group.id,
      meterId: "main",
      breaker: structuredClone(group.breaker),
      crossSectionMm2: group.crossSectionMm2,
      rcd: "group",
      deviceIds: [],
      lockedDeviceIds: [],
      lockedFields: [],
      starWiring: false,
    };
    const added = { ...plan, counters, circuits: [...plan.circuits, circuit] };
    return deviceIds.length === 0 ? added : moveTo(added, circuit.id, deviceIds);
  },

  /** Give a Circuit a name; an empty name goes back to its group's. */
  renameCircuit(plan: Plan, { circuitId, name }: { circuitId: string; name: string }): Plan {
    const circuit = requireCircuit(plan, circuitId);
    const { name: _old, ...rest } = circuit;
    const next = name.trim() === "" ? rest : { ...rest, name: name.trim() };
    return { ...plan, circuits: plan.circuits.map((c) => (c === circuit ? next : c)) };
  },

  /** Delete a Circuit the user added; its devices go back to their suggested Circuit. */
  deleteCircuit(plan: Plan, { circuitId }: { circuitId: string }): Plan {
    if (requireCircuit(plan, circuitId).user !== true)
      throw new EditError("only a Circuit you added can be deleted");
    return removeObjects(plan, "circuits", [circuitId]);
  },

  /** Move devices onto a Circuit of their kind; they are locked there. */
  moveDevices(plan: Plan, { deviceIds, circuitId }: { deviceIds: string[]; circuitId: string }): Plan {
    if (deviceIds.length === 0) throw new EditError("no devices to move");
    return moveTo(plan, circuitId, deviceIds);
  },

  /** Let devices go back to the Circuit the tool suggests. */
  unlockDevices(plan: Plan, { deviceIds }: { deviceIds: string[] }): Plan {
    const gone = new Set(deviceIds);
    return {
      ...plan,
      circuits: plan.circuits.map((c) =>
        c.lockedDeviceIds.some((id) => gone.has(id))
          ? { ...c, lockedDeviceIds: c.lockedDeviceIds.filter((id) => !gone.has(id)) }
          : c,
      ),
    };
  },

  /**
   * Back to suggestions: clear every device lock and every Locked protection field (Meter,
   * 30 mA, breaker, phase) and RCD group. Circuits the user added stay.
   */
  clearCircuitLocks(plan: Plan): Plan {
    return {
      ...plan,
      circuits: plan.circuits.map((c) =>
        c.lockedDeviceIds.length === 0 && c.lockedFields.length === 0
          ? c
          : { ...c, lockedDeviceIds: [], lockedFields: [] },
      ),
      rcdGroups: plan.rcdGroups.some((g) => g.locked)
        ? plan.rcdGroups.map((g) => (g.locked ? { ...g, locked: false } : g))
        : plan.rcdGroups,
    };
  },

  /**
   * "Split circuit" (the fix of load or Outlets over, and of a Locked order over its limit): the
   * Circuit's devices are unlocked and its Locked order cleared, so the proposal splits it as it
   * splits any Circuit over a limit: it keeps its rooms from the board out while they fit, the rest
   * go on new Circuits, and a device that belongs elsewhere (a dedicated oven) goes back there.
   * The group's other Circuits stay as they are.
   */
  splitCircuit(plan: Plan, { circuitId }: { circuitId: string }): Plan {
    const circuit = plan.circuits.find((c) => c.id === circuitId);
    if (circuit === undefined) throw new EditError(`Circuit ${circuitId} does not exist`);
    if (circuit.lockedDeviceIds.length === 0 && circuit.lockedOrder === undefined) return plan;
    const { lockedOrder: _order, ...rest } = circuit;
    return {
      ...plan,
      circuits: plan.circuits.map((c) => (c === circuit ? { ...rest, lockedDeviceIds: [] } : c)),
    };
  },

  /**
   * Re-optimize's split: every Circuit group split again from scratch, keeping every lock
   * (splitting.ts). Circuits that now fit together merge; codes follow board order again.
   */
  resplitCircuits(plan: Plan): Plan {
    return withTopology(plan, { resplit: true });
  },

  /**
   * Set a Circuit group's breaker rating (and curve). Its proposed Circuits take it; a lower one
   * splits the group again by the new load limit.
   */
  setCircuitGroupBreaker(
    plan: Plan,
    { groupId, ratingA, curve }: { groupId: string; ratingA: number; curve?: "B" | "C" },
  ): Plan {
    const group = plan.circuitGroups.find((g) => g.id === groupId);
    if (group === undefined) throw new EditError(`Circuit group ${groupId} does not exist`);
    const parsed = Breaker.safeParse({
      ...group.breaker,
      ratingA,
      ...(curve === undefined ? {} : { curve }),
    });
    if (!parsed.success) throw new EditError(`invalid breaker: ${formatIssues(parsed.error).join("; ")}`);
    return {
      ...plan,
      circuitGroups: plan.circuitGroups.map((g) => (g === group ? { ...g, breaker: parsed.data } : g)),
    };
  },
} satisfies EditHandlers;
