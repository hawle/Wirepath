import {
  circuitSummary,
  placeholderCableType,
  type Circuit,
  type CircuitSummary,
  type Plan,
} from "@wirepath/engine";

/** What a Circuit's header shows on the Circuits cards and in the Circuit diagram. */
export interface CircuitHeading {
  readonly summary: CircuitSummary;
  /** Its code and name, e.g. "L1 Lighting – Kitchen/Dining". */
  readonly title: string;
  /** The placeholder cable's catalog name, e.g. "NYM-J 3x1.5"; undefined when the catalog has none. */
  readonly cableName: string | undefined;
  /** How many of its devices are sockets. */
  readonly sockets: number;
}

/** A Circuit's header, from the engine's summary and the catalog. */
export function circuitHeading(plan: Plan, circuit: Circuit): CircuitHeading {
  const summary = circuitSummary(plan, circuit.id)!;
  const cableId = placeholderCableType(plan.catalog, summary);
  const kindOf = (id: string) => {
    const device = plan.devices.find((d) => d.id === id);
    return plan.catalog.deviceTypes.find((t) => t.id === device?.type)?.kind;
  };
  return {
    summary,
    title: `${circuit.label} ${summary.name}`,
    cableName: plan.catalog.cableTypes.find((c) => c.id === cableId)?.name,
    sockets: circuit.deviceIds.filter((id) => kindOf(id) === "socket").length,
  };
}
