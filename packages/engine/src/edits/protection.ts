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
} from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { circuitSummary } from "../topology.ts";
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

function replaceCircuit(plan: Plan, circuit: Circuit, next: Circuit): Plan {
  return next === circuit
    ? plan
    : { ...plan, circuits: plan.circuits.map((c) => (c === circuit ? next : c)) };
}

/**
 * Circuits of a Meter that is gone or changed its phases: on a removed Meter they go back to the
 * main Meter (their Meter lock dropped) and take a phase there anew; on a Meter that changed its
 * phases their phase is proposed again, its lock dropped, as the old phase may not exist.
 */
function refitCircuits(plan: Plan, meterId: MeterId, removed: boolean): Plan {
  const circuits = plan.circuits.map((c) => {
    if (c.meterId !== meterId) return c;
    const cleared = withoutPhase(c);
    return removed ? { ...withoutLock(cleared, "meter"), meterId: "main" as const } : cleared;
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
    let next: Circuit = { ...circuit, meterId, lockedFields: withLock(circuit.lockedFields, "meter") };
    if (meterId !== circuit.meterId && (meter.phases === 1 || !circuit.lockedFields.includes("phase")))
      next = withoutPhase(next);
    return replaceCircuit(plan, circuit, next);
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
