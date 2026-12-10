import { routedCables } from "./bom/routed.ts";
import { compareIds } from "./ids.ts";
import type { Plan } from "./schema.ts";

/*
 * A Circuit's routed length to its farthest device (PRD #256 stories 38–39; the Circuits card and
 * Inspector show it, voltage drop reads it). A device's way is the cables from the board to it,
 * each end of a cable `from → to` hanging off the cable into its `from`; its length is the sum of
 * their saved Route legs (as the BOM measures them, no slack). Switches are not loads, so their
 * cables count only on the way to a device beyond them. Unknown (null) while any device's way has
 * a cable with no route: a longest that leaves out an unrouted way could be too short.
 */

export interface CircuitLength {
  readonly circuitId: string;
  /** The longest routed way from the board to a device the Circuit feeds; null when unknown. */
  readonly farthestMm: number | null;
  readonly farthestDeviceId: string | null;
}

const cache = new WeakMap<Plan, ReadonlyMap<string, CircuitLength>>();

/** What one cable adds to a way: its routed length, or that and its slack (voltage drop). */
type Measure = (cable: Plan["cables"][number], routedMm: number, boardIds: ReadonlySet<string>) => number;

/**
 * Every Circuit's longest way from the board to a device it feeds, each cable measured by `measure`
 * (its routed length, or that plus slack). A load whose way is unrouted makes the length unknown,
 * or with `skipUnrouted` is left out (voltage drop: "unrouted cables are not checked"), so only a
 * Circuit with no routed way at all is unknown. Not cached: the callers cache.
 */
export function farthestWays(
  plan: Plan,
  measure: Measure,
  { skipUnrouted = false }: { readonly skipUnrouted?: boolean } = {},
): ReadonlyMap<string, CircuitLength> {
  const { cables: routed, boardIds } = routedCables(plan);
  const routedMm = new Map(routed.map((c) => [c.cable.id, measure(c.cable, c.routedMm, boardIds)]));
  const switchTypes = new Set(plan.catalog.deviceTypes.filter((t) => t.kind === "switch").map((t) => t.id));
  const switches = new Set(plan.devices.filter((d) => switchTypes.has(d.type)).map((d) => d.id));
  const cablesOf = new Map<string, Plan["cables"][number][]>();
  for (const cable of plan.cables) {
    const list = cablesOf.get(cable.circuitId) ?? [];
    list.push(cable);
    cablesOf.set(cable.circuitId, list);
  }
  const out = new Map<string, CircuitLength>();
  for (const circuit of plan.circuits) {
    // The cable into each end (the lowest id, should two ever lead into one end).
    const into = new Map<string, Plan["cables"][number]>();
    for (const cable of [...(cablesOf.get(circuit.id) ?? [])].sort((a, b) => compareIds(a.id, b.id)))
      if (!into.has(cable.to)) into.set(cable.to, cable);
    const memo = new Map<string, number | null>();
    /** The routed way to an end; null when a cable on it is unrouted; 0 at the start (the board). */
    const wayTo = (end: string, seen: Set<string>): number | null => {
      const known = memo.get(end);
      if (known !== undefined) return known;
      const cable = into.get(end);
      if (cable === undefined) return 0;
      if (seen.has(end)) return null;
      seen.add(end);
      const own = routedMm.get(cable.id);
      const before = own === undefined ? null : wayTo(cable.from, seen);
      const mm = own === undefined || before === null ? null : before + own;
      memo.set(end, mm);
      return mm;
    };
    let farthestMm: number | null = null;
    let farthestDeviceId: string | null = null;
    let unknown = false;
    const loads = circuit.deviceIds.filter((id) => !switches.has(id));
    for (const id of [...loads].sort(compareIds)) {
      // A load with no cable to it has no way yet: unknown, like an unrouted one.
      const mm = into.has(id) ? wayTo(id, new Set()) : null;
      if (mm === null) unknown ||= !skipUnrouted;
      else if (farthestMm === null || mm > farthestMm) {
        farthestMm = mm;
        farthestDeviceId = id;
      }
    }
    out.set(
      circuit.id,
      unknown || farthestMm === null
        ? { circuitId: circuit.id, farthestMm: null, farthestDeviceId: null }
        : { circuitId: circuit.id, farthestMm, farthestDeviceId },
    );
  }
  return out;
}

/** Every Circuit's routed length to its farthest device, by Circuit id (cached per Plan). */
export function circuitLengths(plan: Plan): ReadonlyMap<string, CircuitLength> {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const out = farthestWays(plan, (_cable, routedMm) => routedMm);
  cache.set(plan, out);
  return out;
}

/** One Circuit's routed length to its farthest device; undefined for no such Circuit. */
export function circuitLength(plan: Plan, circuitId: string): CircuitLength | undefined {
  return circuitLengths(plan).get(circuitId);
}
