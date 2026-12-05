import type { Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";

type Route = Plan["routes"][number];
type Segment = Plan["segments"][number];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const routeEdits = {
  /**
   * Save a routing result (`route()`'s `routes` and `segments`) as the Plan's Routes. Every Route
   * and Segment is replaced, so a cable the result has no Route for (No route found) keeps none.
   * The app folds it into the undo step of the edit it was routed for. Returns the same Plan when
   * nothing changed.
   */
  setRoutes(
    plan: Plan,
    { routes, segments }: { routes: readonly Route[]; segments: readonly Segment[] },
  ): Plan {
    const cables = new Set(plan.cables.map((c) => c.id));
    for (const r of routes) {
      if (!cables.has(r.cableId)) throw new EditError(`cable ${r.cableId} does not exist`);
    }
    const routeIds = new Set(routes.map((r) => r.id));
    for (const s of segments) {
      if (!routeIds.has(s.routeId)) throw new EditError(`route ${s.routeId} does not exist`);
    }
    if (same(plan.routes, routes) && same(plan.segments, segments)) return plan;
    return { ...plan, routes: [...routes], segments: [...segments] };
  },
} satisfies EditHandlers;
