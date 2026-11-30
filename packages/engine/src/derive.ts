import type { Derived, Warning } from "./derived.ts";
import type { Plan } from "./schema.ts";

/** One Warning rule: every Warning it raises for the Plan, each listing its objects in `objectIds`. */
type WarningRule = (plan: Plan) => Warning[];

/**
 * Every Warning rule. To add one, write a WarningRule (in its own module when it grows) and add
 * it here; `derive` runs them in this order.
 */
const WARNING_RULES: readonly WarningRule[] = [];

const cache = new WeakMap<Plan, Derived>();

/**
 * Everything recomputed from a Plan. Cached per Plan value: the same Plan object gives the same
 * Derived object, and an edited Plan (a new object) is recomputed.
 */
export function derive(plan: Plan): Derived {
  let derived = cache.get(plan);
  if (derived === undefined) {
    derived = { warnings: WARNING_RULES.flatMap((rule) => rule(plan)) };
    cache.set(plan, derived);
  }
  return derived;
}
