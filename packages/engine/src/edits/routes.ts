import type { Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";

type Route = Plan["routes"][number];
type RouteLeg = Plan["routeLegs"][number];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const routeEdits = {
  /**
   * Save a routing result (`route()`'s `routes` and `routeLegs`) as the Plan's Routes. Every Route
   * and Route leg is replaced, so a cable the result has no Route for (No route found) keeps none.
   * The app folds it into the undo step of the edit it was routed for. Returns the same Plan when
   * nothing changed.
   */
  setRoutes(
    plan: Plan,
    { routes, routeLegs }: { routes: readonly Route[]; routeLegs: readonly RouteLeg[] },
  ): Plan {
    const cables = new Set(plan.cables.map((c) => c.id));
    for (const r of routes) {
      if (!cables.has(r.cableId)) throw new EditError(`cable ${r.cableId} does not exist`);
    }
    const routeIds = new Set(routes.map((r) => r.id));
    for (const s of routeLegs) {
      if (!routeIds.has(s.routeId)) throw new EditError(`route ${s.routeId} does not exist`);
    }
    if (same(plan.routes, routes) && same(plan.routeLegs, routeLegs)) return plan;
    return { ...plan, routes: [...routes], routeLegs: [...routeLegs] };
  },
} satisfies EditHandlers;
