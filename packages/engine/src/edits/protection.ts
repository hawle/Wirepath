import { NEW_METER } from "../defaults.ts";
import {
  Breaker,
  CIRCUIT_FIELDS,
  Meter,
  METER_IDS,
  type Circuit,
  type CircuitField,
  type MeterId,
  type Plan,
  type RcdGroup,
} from "../schema.ts";
import { newRcdGroup } from "../rcd-groups.ts";
import { formatIssues } from "../serialize.ts";
import { circuitSummary, withTopology } from "../topology.ts";
import { EditError, type EditHandlers } from "./common.ts";

/*
 * The user's changes to Meters (Project settings → Supply) and to a Circuit's protection (PRD #256
 * stories 53, 56). Each Circuit edit sets one field and Locks only that field; the topology, run
 * by `applyEdit` after each, keeps a Locked field and proposes the others again (protection.ts).
 */

function requireCircuit(plan: Plan, id: string): Circuit {
  const circuit = plan.circuits.find((c) => c.id === id);
  if (circuit === undefined) throw new EditError(`Circuit ${id} does not exist`);
  return circuit;
}

function requireMeter(plan: Plan, id: MeterId): Meter {
  const meter = plan.meters.find((m) => m.id === id);
  if (meter === undefined) throw new EditError(`the project has no ${id} Meter`);
  return meter;
}

/** The fields with `field` added, in `CIRCUIT_FIELDS` order. */
const withLock = (fields: readonly CircuitField[], field: CircuitField): CircuitField[] =>
  CIRCUIT_FIELDS.filter((f) => f === field || fields.includes(f));

const withoutLock = (circuit: Circuit, field: CircuitField): Circuit =>
  circuit.lockedFields.includes(field)
    ? { ...circuit, lockedFields: circuit.lockedFields.filter((f) => f !== field) }
    : circuit;

/** The Circuit with its phase cleared, so the proposal puts it on the least-loaded one again. */
function withoutPhase(circuit: Circuit): Circuit {
  const unlocked = withoutLock(circuit, "phase");
  if (unlocked.phase === undefined) return unlocked;
  const { phase: _old, ...rest } = unlocked;
  return rest;
}

/**
 * The Circuit off its RCD group, for a move to another Meter: the proposal places it in one there.
 * A Locked RCBO or No RCD stays (it does not depend on the Meter).
 */
function withoutRcdGroup(circuit: Circuit): Circuit {
  if (circuit.rcd !== "group") return circuit;
  const unlocked = withoutLock(circuit, "rcd");
  if (unlocked.rcdGroup === undefined) return unlocked;
  const { rcdGroup: _old, ...rest } = unlocked;
  return rest;
}

/**
 * The Circuit moved onto a Meter, its Meter Locked: it takes a phase anew there (a Locked phase
 * stays on a 3-phase Meter) and an RCD group there.
 */
function onMeter(circuit: Circuit, meter: Meter): Circuit {
  let next: Circuit = {
    ...circuit,
    meterId: meter.id,
    lockedFields: withLock(circuit.lockedFields, "meter"),
  };
  if (meter.id !== circuit.meterId) {
    next = withoutRcdGroup(next);
    if (meter.phases === 1 || !circuit.lockedFields.includes("phase")) next = withoutPhase(next);
  }
  return next;
}

function replaceCircuit(plan: Plan, circuit: Circuit, next: Circuit): Plan {
  return next === circuit
    ? plan
    : { ...plan, circuits: plan.circuits.map((c) => (c === circuit ? next : c)) };
}

/**
 * Circuits of a Meter that is gone or changed its phases: on a removed Meter they go back to the
 * main Meter (their Meter lock dropped) and take a phase there anew; on a Meter that changed its
 * phases their phase is proposed again, its lock dropped as L2 or L3 may not exist, but a Locked
 * L1 stays (it is there on 1 and on 3 phases).
 */
function refitCircuits(plan: Plan, meterId: MeterId, removed: boolean): Plan {
  const circuits = plan.circuits.map((c) => {
    if (c.meterId !== meterId) return c;
    if (!removed && c.phase === 1 && c.lockedFields.includes("phase")) return c;
    const cleared = withoutPhase(c);
    return removed
      ? { ...withoutLock(withoutRcdGroup(cleared), "meter"), meterId: "main" as const }
      : cleared;
  });
  return circuits.every((c, i) => c === plan.circuits[i]) ? plan : { ...plan, circuits };
}

export const protectionEdits = {
  /** Add an optional Meter (Night, H-tariff or Other), 1 × 16 A; each at most once, in their order. */
  addMeter(plan: Plan, { meterId }: { meterId: MeterId }): Plan {
    if (!METER_IDS.includes(meterId)) throw new EditError(`unknown Meter ${String(meterId)}`);
    if (plan.meters.some((m) => m.id === meterId))
      throw new EditError(`the ${meterId} Meter is already there`);
    const meters = [...plan.meters, { id: meterId, ...NEW_METER }].sort(
      (a, b) => METER_IDS.indexOf(a.id) - METER_IDS.indexOf(b.id),
    );
    return { ...plan, meters };
  },

  /** Set a Meter's phases and main fuse. Its Circuits' phases are proposed again when its phases change. */
  setMeter(
    plan: Plan,
    { meterId, phases, mainFuseA }: { meterId: MeterId; phases?: 1 | 3; mainFuseA?: number },
  ): Plan {
    const meter = requireMeter(plan, meterId);
    const parsed = Meter.safeParse({
      ...meter,
      ...(phases === undefined ? {} : { phases }),
      ...(mainFuseA === undefined ? {} : { mainFuseA }),
    });
    if (!parsed.success) throw new EditError(`invalid Meter: ${formatIssues(parsed.error).join("; ")}`);
    const next = parsed.data;
    if (next.phases === meter.phases && next.mainFuseA === meter.mainFuseA) return plan;
    const changed = { ...plan, meters: plan.meters.map((m) => (m === meter ? next : m)) };
    return next.phases === meter.phases ? changed : refitCircuits(changed, meterId, false);
  },

  /** Remove an optional Meter; its Circuits go back to the main Meter. The main Meter always stays. */
  removeMeter(plan: Plan, { meterId }: { meterId: MeterId }): Plan {
    if (meterId === "main") throw new EditError("the main Meter is always there");
    requireMeter(plan, meterId);
    return refitCircuits({ ...plan, meters: plan.meters.filter((m) => m.id !== meterId) }, meterId, true);
  },

  /**
   * Move a Circuit onto a Meter, Locking its Meter. It takes a phase anew there (a Locked phase
   * stays on a 3-phase Meter).
   */
  setCircuitMeter(plan: Plan, { circuitId, meterId }: { circuitId: string; meterId: MeterId }): Plan {
    const circuit = requireCircuit(plan, circuitId);
    const meter = requireMeter(plan, meterId);
    if (circuit.meterId === meterId && circuit.lockedFields.includes("meter")) return plan;
    return replaceCircuit(plan, circuit, onMeter(circuit, meter));
  },

  /**
   * Set a Circuit's 30 mA protection, Locking it ("rcd"): an RCD group's id (on another Meter, the
   * Circuit moves there too, Locking its Meter), "new" (a new RCD on its Meter), "rcbo" (its own
   * RCBO) or "none" (No RCD, which the rule checks Warn about).
   */
  setCircuitRcd(plan: Plan, { circuitId, to }: { circuitId: string; to: string }): Plan {
    const circuit = requireCircuit(plan, circuitId);
    if (to === "rcbo" || to === "none") {
      if (circuit.rcd === to && circuit.lockedFields.includes("rcd")) return plan;
      const { rcdGroup: _old, ...rest } = circuit;
      return replaceCircuit(plan, circuit, {
        ...rest,
        rcd: to,
        lockedFields: withLock(circuit.lockedFields, "rcd"),
      });
    }
    let next = circuit;
    let rcdGroups = plan.rcdGroups;
    let counters = plan.counters;
    let group: RcdGroup;
    if (to === "new") {
      counters = { ...plan.counters };
      group = newRcdGroup(plan, circuit.meterId, counters);
      rcdGroups = [...rcdGroups, group];
    } else {
      const found = plan.rcdGroups.find((g) => g.id === to);
      if (found === undefined) throw new EditError(`RCD group ${to} does not exist`);
      group = found;
      if (group.meterId !== circuit.meterId) next = onMeter(circuit, requireMeter(plan, group.meterId));
    }
    if (next.rcd === "group" && next.rcdGroup === group.id && next.lockedFields.includes("rcd")) return plan;
    next = { ...next, rcd: "group", rcdGroup: group.id, lockedFields: withLock(next.lockedFields, "rcd") };
    return { ...replaceCircuit(plan, circuit, next), rcdGroups, counters };
  },

  /** Set an RCD group's rating, Locking the group so Re-optimize keeps it. */
  setRcdGroupRating(plan: Plan, { groupId, ratingA }: { groupId: string; ratingA: number }): Plan {
    const group = plan.rcdGroups.find((g) => g.id === groupId);
    if (group === undefined) throw new EditError(`RCD group ${groupId} does not exist`);
    if (!Number.isFinite(ratingA) || ratingA <= 0) throw new EditError("an RCD's rating must be above 0 A");
    if (group.ratingA === ratingA && group.locked) return plan;
    return {
      ...plan,
      rcdGroups: plan.rcdGroups.map((g) => (g === group ? { ...g, ratingA, locked: true } : g)),
    };
  },

  /** "RCD groups | RCBO per circuit" (Project settings → Rules and the Circuits page header). */
  setRcboPerCircuit(plan: Plan, { on }: { on: boolean }): Plan {
    if (plan.ruleSet.rcboPerCircuit === on) return plan;
    return { ...plan, ruleSet: { ...plan.ruleSet, rcboPerCircuit: on } };
  },

  /**
   * "Re-propose RCD groups" (the fix of the RCD Warnings, #274): unlock every RCD group and every
   * Circuit's RCD group choice (a Locked RCBO or No RCD stays), and propose the groups again.
   */
  reproposeRcdGroups(plan: Plan): Plan {
    const unlocked: Plan = {
      ...plan,
      rcdGroups: plan.rcdGroups.map((g) => (g.locked ? { ...g, locked: false } : g)),
      circuits: plan.circuits.map((c) => (c.rcd === "group" ? withoutLock(c, "rcd") : c)),
    };
    return withTopology(unlocked, { reproposeRcds: true });
  },

  /** Set a Circuit's MCB curve and rating, Locking its breaker; poles follow the Circuit. */
  setCircuitBreaker(
    plan: Plan,
    { circuitId, curve, ratingA }: { circuitId: string; curve: "B" | "C"; ratingA: number },
  ): Plan {
    const circuit = requireCircuit(plan, circuitId);
    const parsed = Breaker.safeParse({ ...circuit.breaker, curve, ratingA });
    if (!parsed.success) throw new EditError(`invalid breaker: ${formatIssues(parsed.error).join("; ")}`);
    return replaceCircuit(plan, circuit, {
      ...circuit,
      breaker: parsed.data,
      lockedFields: withLock(circuit.lockedFields, "breaker"),
    });
  },

  /**
   * Set a Circuit's Cross-section, Locking it ("Use 2.5 mm²", the voltage drop's next size up). Its
   * cables take a catalog Sheathed cable of that size; a size the catalog has no such cable of is
   * refused.
   */
  setCircuitCrossSection(
    plan: Plan,
    { circuitId, crossSectionMm2 }: { circuitId: string; crossSectionMm2: number },
  ): Plan {
    const circuit = requireCircuit(plan, circuitId);
    if (!plan.catalog.cableTypes.some((t) => t.kind === "sheathed" && t.crossSectionMm2 === crossSectionMm2))
      throw new EditError(`the catalog has no Sheathed cable of ${crossSectionMm2} mm²`);
    if (circuit.crossSectionMm2 === crossSectionMm2 && circuit.lockedFields.includes("crossSection"))
      return plan;
    return replaceCircuit(plan, circuit, {
      ...circuit,
      crossSectionMm2,
      lockedFields: withLock(circuit.lockedFields, "crossSection"),
    });
  },

  /**
   * "Rebalance phases" (the phase balance and main fuse fix): the unlocked 1-phase Circuits of one
   * Meter placed again, largest load first, onto the least-loaded phase. Locked phases stay, and
   * nothing is Locked; other Meters are untouched.
   */
  rebalancePhases(plan: Plan, { meterId }: { meterId: MeterId }): Plan {
    requireMeter(plan, meterId);
    return withTopology(plan, { rebalanceMeter: meterId });
  },

  /** Put a 1-phase Circuit on a phase of its 3-phase Meter, Locking its phase. */
  setCircuitPhase(plan: Plan, { circuitId, phase }: { circuitId: string; phase: 1 | 2 | 3 }): Plan {
    const circuit = requireCircuit(plan, circuitId);
    if (![1, 2, 3].includes(phase)) throw new EditError(`there is no phase ${String(phase)}`);
    if (circuitSummary(plan, circuitId)!.phases === 3)
      throw new EditError("a 3-phase Circuit is on all three phases");
    if (requireMeter(plan, circuit.meterId).phases === 1 && phase !== 1)
      throw new EditError(`the ${circuit.meterId} Meter is 1-phase`);
    return replaceCircuit(plan, circuit, {
      ...circuit,
      phase,
      lockedFields: withLock(circuit.lockedFields, "phase"),
    });
  },

  /** Lock a field as it is now (the Inspector's open padlock). */
  lockCircuitField(plan: Plan, { circuitId, field }: { circuitId: string; field: CircuitField }): Plan {
    const circuit = requireCircuit(plan, circuitId);
    if (!CIRCUIT_FIELDS.includes(field)) throw new EditError(`unknown Circuit field ${String(field)}`);
    if (field === "phase" && circuit.phase === undefined)
      throw new EditError("a 3-phase Circuit is on all three phases");
    if (circuit.lockedFields.includes(field)) return plan;
    return replaceCircuit(plan, circuit, { ...circuit, lockedFields: withLock(circuit.lockedFields, field) });
  },

  /** Unlock one field, or with no field every field (Unlock all); the proposal takes them back. */
  unlockCircuitField(plan: Plan, { circuitId, field }: { circuitId: string; field?: CircuitField }): Plan {
    const circuit = requireCircuit(plan, circuitId);
    const lockedFields = field === undefined ? [] : circuit.lockedFields.filter((f) => f !== field);
    if (lockedFields.length === circuit.lockedFields.length) return plan;
    return replaceCircuit(plan, circuit, { ...circuit, lockedFields });
  },
} satisfies EditHandlers;
