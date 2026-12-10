import { circuitSummary, type Circuit, type CircuitSummary, type Plan } from "@wirepath/engine";

/** What a Circuit's header shows on the Circuits cards and in the Circuit diagram. */
export interface CircuitHeading {
  readonly summary: CircuitSummary;
  /** Its code and name, e.g. "L1 Lighting – Kitchen/Dining". */
  readonly title: string;
  /**
   * The catalog name of the cable from the board (its Feeder or Direct connection, else its first
   * cable), e.g. "MBCu (NYM-J) 3×1.5"; undefined when it has no cable.
   */
  readonly cableName: string | undefined;
  /** How many of its devices are sockets. */
  readonly sockets: number;
}

/** A Circuit's header, from the engine's summary and the catalog. */
export function circuitHeading(plan: Plan, circuit: Circuit): CircuitHeading {
  const summary = circuitSummary(plan, circuit.id)!;
  const cables = plan.cables.filter((c) => c.circuitId === circuit.id);
  const first = cables.find((c) => c.kind === "feeder" || c.kind === "direct") ?? cables[0];
  const kindOf = (id: string) => {
    const device = plan.devices.find((d) => d.id === id);
    return plan.catalog.deviceTypes.find((t) => t.id === device?.type)?.kind;
  };
  return {
    summary,
    title: `${circuit.label} ${summary.name}`,
    cableName: plan.catalog.cableTypes.find((c) => c.id === first?.type)?.name,
    sockets: circuit.deviceIds.filter((id) => kindOf(id) === "socket").length,
  };
}
