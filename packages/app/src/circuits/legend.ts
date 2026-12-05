import { boardOrder, type Plan } from "@wirepath/engine";
import { circuitColors } from "./colors.ts";
import { circuitHeading } from "./heading.ts";

/** One Circuit in the legend. */
export interface LegendEntry {
  readonly id: string;
  /** Its code, e.g. "L1". */
  readonly code: string;
  /** Its name, e.g. "Lighting – Kitchen/Dining". */
  readonly name: string;
  readonly color: string;
  /** How many cables it has. */
  readonly cables: number;
}

/** The legend's three columns, each in board order. */
export interface Legend {
  readonly lights: readonly LegendEntry[];
  readonly sockets: readonly LegendEntry[];
  readonly appliances: readonly LegendEntry[];
  /** Every entry, in board order. */
  readonly all: readonly LegendEntry[];
}

const cache = new WeakMap<Plan, Legend>();

/** The Circuit legend for a Plan: code, name, colour and cable count, in Lights | Sockets | Appliances. */
export function circuitLegend(plan: Plan): Legend {
  let legend = cache.get(plan);
  if (legend === undefined) {
    const colors = circuitColors(plan);
    const cables = new Map<string, number>();
    for (const c of plan.cables) cables.set(c.circuitId, (cables.get(c.circuitId) ?? 0) + 1);
    const lights: LegendEntry[] = [];
    const sockets: LegendEntry[] = [];
    const appliances: LegendEntry[] = [];
    const all: LegendEntry[] = [];
    for (const circuit of boardOrder(plan)) {
      const heading = circuitHeading(plan, circuit);
      const entry: LegendEntry = {
        id: circuit.id,
        code: circuit.label,
        name: heading.summary.name,
        color: colors.get(circuit.id) ?? "currentColor",
        cables: cables.get(circuit.id) ?? 0,
      };
      all.push(entry);
      const feeds = heading.summary.feeds;
      (feeds === "lights" ? lights : feeds === "sockets" ? sockets : appliances).push(entry);
    }
    legend = { lights, sockets, appliances, all };
    cache.set(plan, legend);
  }
  return legend;
}
