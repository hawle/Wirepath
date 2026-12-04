import { derive, type Plan } from "@wirepath/engine";
import type { Session } from "../session/store.ts";
import { useSession } from "../session/store.ts";
import { useMemo } from "react";
import { useTopology } from "../prototypeWiring/wiringStore.ts"; // PROTOTYPE (prototype/circuit-list-shadcn)
import { warningEntries } from "./entries.ts";
import type { WarningEntry } from "./types.ts";

/**
 * The Plan Warnings are computed from: the last committed one. While a gesture is open the
 * Plan on screen is a preview, and Warnings wait for the gesture to end.
 */
export const committedPlan = (s: Pick<Session, "history">): Plan | null =>
  s.history === null ? null : (s.history.gestureBase ?? s.history.present);

const cache = new WeakMap<Plan, WarningEntry[]>();

/** The Warnings of a Plan, placed on it. The same Plan value gives the same array. */
export function entriesOf(plan: Plan): WarningEntry[] {
  let entries = cache.get(plan);
  if (entries === undefined) {
    entries = warningEntries(plan, derive(plan).warnings);
    cache.set(plan, entries);
  }
  return entries;
}

const none: WarningEntry[] = [];

/** The current Warnings, recomputed per committed Plan only. */
export function useWarningEntries(): WarningEntry[] {
  const base = useSession((s) => {
    const plan = committedPlan(s);
    return plan === null ? none : entriesOf(plan);
  });
  // PROTOTYPE (prototype/circuit-list-shadcn): the topology Warnings join the list.
  const plan = useSession((s) => committedPlan(s));
  const topo = useTopology();
  return useMemo(
    () => (plan === null || topo === null || topo.warnings.length === 0 ? base : [...base, ...warningEntries(plan, topo.warnings)]),
    [base, plan, topo],
  );
}
