import { readFileSync } from "node:fs";
import type { Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/** Hand-drawn routes on the Milestone 5 houses, for the Segment and Conduit tests. */

export const load = (house: string): Plan =>
  deepFreeze(
    parseAnyPlan(
      JSON.parse(readFileSync(new URL(`./fixtures/m5/${house}-plan.json`, import.meta.url), "utf8")),
    ).plan,
  );

/** The sample house's Circuit L1 cables. */
export const FEEDER = "cable:circuit-1:feeder:device-1:box%3Aspace-2%3Aroom-junction%3A1.5:1";
export const HUB =
  "cable:circuit-1:hub-link:box%3Aspace-2%3Aroom-junction%3A1.5:box%3Aspace-4%3Aroom-junction%3A1.5:1";
export const SWITCH = "cable:circuit-1:switch-cable:box%3Aspace-2%3Aroom-junction%3A1.5:device-3:1";

type Kind = Plan["routeLegs"][number]["kind"];
export type P = { x: number; y: number; z: number };
export type Leg = { kind: Kind; path: P[] };

/** The plan with only these cables routed, along these legs. */
export function onlyRoutes(plan: Plan, routes: Readonly<Record<string, readonly Leg[]>>): Plan {
  const kept = plan.routes.filter((r) => routes[r.cableId] !== undefined);
  const routeLegs: Plan["routeLegs"] = [];
  const out = kept.map((r) => {
    const legs = routes[r.cableId]!.map((l, i) => ({
      id: `leg:test:${r.cableId}:${i + 1}`,
      routeId: r.id,
      ...l,
    }));
    routeLegs.push(...legs);
    return { ...r, legIds: legs.map((l) => l.id) };
  });
  return { ...plan, routes: out, routeLegs };
}

/** The sample's attic cable plane. */
export const ATTIC = 2950;
export const at = (x: number, y: number, z = ATTIC): P => ({ x, y, z });
export const attic = (...path: P[]): Leg => ({ kind: "attic", path });
export const drop = (x: number, y: number, z0: number, z1 = ATTIC): Leg => ({
  kind: "drop",
  path: [at(x, y, z0), at(x, y, z1)],
});
