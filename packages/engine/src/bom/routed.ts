import { distance3 } from "../geometry.ts";
import { compareIds } from "../ids.ts";
import type { CableKind, Plan } from "../schema.ts";
import { boardOrder } from "../topology.ts";

type Cable = Plan["cables"][number];

/** A cable the BOM leaves out of every total because it has no saved route. */
export interface UnroutedCable {
  readonly cableId: string;
  readonly circuitId: string;
  readonly kind: CableKind;
  readonly from: string;
  readonly to: string;
}

/**
 * What every BOM section starts from: the routed cables with their lengths (in BOM order) and the
 * unrouted ones. A section reads only `cables` and never guesses a length for an unrouted cable.
 */
export interface RoutedCables {
  /** Routed cables in BOM order: Circuit in board order, then cable kind, then id. */
  readonly cables: readonly { readonly cable: Cable; readonly routedMm: number }[];
  readonly unrouted: readonly UnroutedCable[];
  /** Device ids of the boards: their cable ends get board slack. */
  readonly boardIds: ReadonlySet<string>;
}

/** Cable kinds from the board outwards: the order the BOM lists a Circuit's cables in. */
export const CABLE_KIND_ORDER: Record<CableKind, number> = {
  feeder: 0,
  "hub-link": 1,
  "chain-hop": 2,
  "switch-cable": 3,
  direct: 4,
};
/** BOM order of cables: Circuit by label in board order (L1, L2…, S1…, D1…), cable kind, id. */
export function cableOrder(plan: Plan): (a: Cable, b: Cable) => number {
  const byCircuit = circuitOrder(plan);
  return (a, b) =>
    byCircuit(a.circuitId, b.circuitId) ||
    CABLE_KIND_ORDER[a.kind] - CABLE_KIND_ORDER[b.kind] ||
    compareIds(a.id, b.id);
}

/** Board order of Circuits by id: the topology's `boardOrder` (L1, L2…, S1…, D1…), then id. */
export function circuitOrder(plan: Plan): (a: string, b: string) => number {
  const index = new Map(boardOrder(plan).map((c, i) => [c.id, i]));
  const rank = (circuitId: string) => index.get(circuitId) ?? Infinity;
  return (a, b) => rank(a) - rank(b) || compareIds(a, b);
}

const dist = distance3;

/** Splits the Plan's cables into routed (with the length of their saved Route legs) and unrouted. */
export function routedCables(plan: Plan): RoutedCables {
  const routeOf = new Map(plan.routes.map((r) => [r.cableId, r]));
  const legs = new Map(plan.routeLegs.map((l) => [l.id, l]));
  const boardTypes = new Set(plan.catalog.deviceTypes.filter((t) => t.kind === "board").map((t) => t.id));
  const boardIds = new Set(plan.devices.filter((d) => boardTypes.has(d.type)).map((d) => d.id));
  const cables: { cable: Cable; routedMm: number }[] = [];
  const unrouted: UnroutedCable[] = [];
  for (const cable of [...plan.cables].sort(cableOrder(plan))) {
    const route = routeOf.get(cable.id);
    const routeLegs = (route?.legIds ?? []).flatMap((id) => legs.get(id) ?? []);
    if (routeLegs.length === 0) {
      const { id: cableId, circuitId, kind, from, to } = cable;
      unrouted.push({ cableId, circuitId, kind, from, to });
      continue;
    }
    // Leg by leg in route order, so the sum is the same whatever order the Plan lists them in.
    let routedMm = 0;
    for (const leg of routeLegs)
      for (let i = 1; i < leg.path.length; i++) routedMm += dist(leg.path[i - 1]!, leg.path[i]!);
    cables.push({ cable, routedMm });
  }
  return { cables, unrouted, boardIds };
}
