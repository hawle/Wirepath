import { circuitLoads } from "../circuit-load.ts";
import type { Warning } from "../derived.ts";
import type { Plan } from "../schema.ts";

/*
 * Circuit Warnings from the load model (PRD #256 story 46). The other load rules (load over the
 * breaker, Outlets per Circuit, with their Suggested fixes) come with the rule checks (#274).
 */

const kW = (w: number) => (w / 1000).toFixed(1);

/**
 * A Circuit with a Locked wiring order is never split (splitting.ts), so going over a limit is a
 * Warning instead. Its "Split circuit" fix comes with the rule checks.
 */
export function lockedOrderOverLimit(plan: Plan): Warning[] {
  const loads = circuitLoads(plan);
  return plan.circuits.flatMap((circuit): Warning[] => {
    const load = loads.get(circuit.id);
    if (circuit.lockedOrder === undefined || load === undefined) return [];
    if (!load.overOutlets && !load.overLoad) return [];
    const over = load.overOutlets
      ? `${load.outlets} of ${load.maxOutlets} Outlets`
      : `${kW(load.assessedLoadW)} of ${kW(load.limitW)} kW`;
    return [
      {
        ruleId: "locked-order-over-limit",
        severity: "warning",
        objectIds: [circuit.id],
        params: {
          circuit: circuit.label,
          limit: load.overOutlets ? "outlets" : "load",
          outlets: load.outlets,
          maxOutlets: load.maxOutlets ?? 0,
          loadW: Math.round(load.assessedLoadW),
          limitW: Math.round(load.limitW),
        },
        message: `${circuit.label}'s Locked order is over its limit: ${over}`,
      },
    ];
  });
}
