import { derive, type Plan, type Warning } from "@wirepath/engine";
import { useRouting } from "../routing/routingStore.ts";
import type { Session } from "../session/store.ts";
import { useSession } from "../session/store.ts";
import { warningEntries } from "./entries.ts";
import type { WarningEntry } from "./types.ts";

/**
 * The Plan Warnings are computed from: the last committed one. While a gesture is open the
 * Plan on screen is a preview, and Warnings wait for the gesture to end.
 */
export const committedPlan = (s: Pick<Session, "history">): Plan | null =>
  s.history === null ? null : (s.history.gestureBase ?? s.history.present);

const noWarnings: readonly Warning[] = [];
const cache = new WeakMap<Plan, { routing: readonly Warning[]; entries: WarningEntry[] }>();

/**
 * The Warnings of a Plan, placed on it: `derive`'s, then the routing ones (`route()` raises
 * those, not `derive`). The same Plan and routing Warnings give the same array.
 */
export function entriesOf(plan: Plan, routing: readonly Warning[] = noWarnings): WarningEntry[] {
  const cached = cache.get(plan);
  if (cached !== undefined && cached.routing === routing) return cached.entries;
  // A routing Warning kept from the run before (see useWarningEntries) goes once its cable or box has.
  const ids = new Set([...plan.cables.map((c) => c.id), ...plan.boxes.map((b) => b.id)]);
  const current = routing.filter((w) => w.objectIds.every((id) => ids.has(id)));
  const entries = warningEntries(plan, [...derive(plan).warnings, ...current]);
  cache.set(plan, { routing, entries });
  return entries;
}

const none: WarningEntry[] = [];

/**
 * The current Warnings, recomputed per committed Plan only. The last routing result's Warnings
 * count while they belong to that Plan, and while the next run is under way (so they do not blink).
 */
export function useWarningEntries(): WarningEntry[] {
  const plan = useSession(committedPlan);
  const routing = useRouting((s) =>
    s.result !== null && (s.resultPlan === plan || s.running) ? s.result.warnings : noWarnings,
  );
  return plan === null ? none : entriesOf(plan, routing);
}
