import type { Plan } from "@wirepath/engine";
import { useRef } from "react";
import { useSession } from "../session/store.ts";

type PlanKey = keyof Plan;

/** The parts of a Plan only the Routes layers read. */
const ROUTE_KEYS: readonly PlanKey[] = ["routes", "routeLegs"];

/** What the 2D Routes layer reads. */
export const ROUTES_LAYER_KEYS: readonly PlanKey[] = [
  ...ROUTE_KEYS,
  "levels",
  "spaces",
  "atticAreas",
  "boxes",
  "cables",
  "circuits",
  "circuitGroups",
  "devices",
  "catalog",
];

/** `next` differs from `previous` in its Routes and Route legs at most (each other part is the same value). */
export function onlyRoutesChanged(previous: Plan, next: Plan): boolean {
  if (previous === next) return true;
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)] as PlanKey[]);
  for (const key of keys) if (!ROUTE_KEYS.includes(key) && previous[key] !== next[key]) return false;
  return true;
}

/** None of `keys` changed between the two Plans. */
const sameParts = (keys: readonly PlanKey[]) => (previous: Plan, next: Plan) =>
  keys.every((key) => previous[key] === next[key]);

/**
 * The Plan from the last render while `unchanged(last, plan)` holds, else `plan`: memoized views
 * given it skip renders that change nothing they draw.
 */
function useKeptPlan(plan: Plan | null, unchanged: (previous: Plan, next: Plan) => boolean): Plan | null {
  const kept = useRef(plan);
  if (plan === null || kept.current === null || !unchanged(kept.current, plan)) kept.current = plan;
  return kept.current;
}

/** For views that never draw Routes: a routing result folded in does not re-render them. */
export const useSameUnlessRoutes = (plan: Plan | null) => useKeptPlan(plan, onlyRoutesChanged);

/** For the Routes layer: an edit that changes nothing it draws (a name, a Wall) does not re-render it. */
export const useSameForRoutes = (plan: Plan | null) => useKeptPlan(plan, sameParts(ROUTES_LAYER_KEYS));

let lastApartFromRoutes: Plan | null = null;

/**
 * The Plan on screen, for components that never show Routes (the top bar, the Inspector): it
 * stays the same value while only the Routes change, so a routing result does not re-render them.
 */
export function usePlanApartFromRoutes(): Plan | null {
  return useSession((s) => {
    const plan = s.plan;
    if (plan === null || lastApartFromRoutes === null || !onlyRoutesChanged(lastApartFromRoutes, plan))
      lastApartFromRoutes = plan;
    return lastApartFromRoutes;
  });
}
