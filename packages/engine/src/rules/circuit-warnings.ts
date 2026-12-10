import { circuitLoads, loadLimitW, loadRules } from "../circuit-load.ts";
import type { Warning } from "../derived.ts";
import { MAX_CATALOG_RATING_A, overCatalog } from "../protection.ts";
import type { Plan } from "../schema.ts";
import { splitCircuitFix } from "../warning-fixes.ts";

/*
 * Circuit Warnings from the load model (PRD #256 story 46). The other load rules (load over the
 * breaker, Outlets per Circuit) are in protection-checks.ts.
 */

const kW = (w: number) => (w / 1000).toFixed(1);

/**
 * A Circuit with a Locked wiring order is never split (splitting.ts), so going over a limit is a
 * Warning instead, with the fix "Split circuit" (which clears the Locked order).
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
        suggestedFix: [splitCircuitFix(circuit.id)],
      },
    ];
  });
}

/**
 * A dedicated Circuit whose assessed load needs more than B25, the largest rating a catalog cable
 * (4 mm²) carries (PRD #256 story 50): a red Safety Warning. The proposal keeps B25 on 4 mm².
 */
export function noCatalogCable(plan: Plan): Warning[] {
  const loads = circuitLoads(plan);
  const rules = loadRules(plan);
  return plan.circuits.flatMap((circuit): Warning[] => {
    const load = loads.get(circuit.id);
    if (load === undefined || (load.feeds !== "dedicated" && load.feeds !== "direct")) return [];
    if (!overCatalog(rules, load.assessedLoadW, load.phases)) return [];
    const limitW = loadLimitW(rules, MAX_CATALOG_RATING_A, load.phases);
    return [
      {
        ruleId: "no-catalog-cable",
        severity: "error",
        objectIds: [circuit.id],
        params: {
          circuit: circuit.label,
          loadW: Math.round(load.assessedLoadW),
          limitW: Math.round(limitW),
          ratingA: MAX_CATALOG_RATING_A,
        },
        message: `No catalog cable for this load: ${circuit.label} needs ${kW(load.assessedLoadW)} kW, B${MAX_CATALOG_RATING_A} on 4 mm² carries ${kW(limitW)} kW`,
      },
    ];
  });
}
