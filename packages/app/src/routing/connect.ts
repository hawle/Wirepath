import { buildRoutingInput, type Plan, type RoutingResult } from "@wirepath/engine";
import type { createSessionStore } from "../session/store.ts";
import type { RoutingClient } from "./client.ts";
import type { RoutingJob } from "./protocol.ts";
import type { RoutingStore } from "./routingStore.ts";

type SessionStore = ReturnType<typeof createSessionStore>;

/** What a run routes: every cable (after an edit), or only the cables with no saved Route. */
type RunKind = "full" | "missing";

/**
 * Keep the Plan's Routes in step with the Plan, routing in the Worker (PRD #172 "Incremental
 * re-route", "Worker"):
 *
 * - **After a committed edit** (on release, never during a gesture) a full route runs. Its Routes
 *   are saved by a `setRoutes` edit folded into that edit's undo step (`foldIntoStep`).
 * - **When a project opens, or the Plan is replaced otherwise** (Undo, Redo, a Snapshot restored)
 *   saved Routes stay; only the cables with no saved Route are routed. A Plan whose result is
 *   already known (an Undo back to it) needs no run at all.
 * - A newer run supersedes the one under way, and an Undo before the result arrives cancels it.
 *
 * #188 swaps the full route after an edit for an incremental one: `jobFor` is the seam.
 * Returns the function that disconnects it.
 */
export function connectRouting(
  session: SessionStore,
  client: RoutingClient,
  routing: RoutingStore,
): () => void {
  const results = new WeakMap<Plan, RoutingResult>();
  /** The Plan the run under way routes. */
  let pendingFrom: Plan | null = null;
  /** A result is being folded in: that Plan change is ours. */
  let folding = false;

  const jobFor = (plan: Plan, kind: RunKind): RoutingJob => {
    const input = buildRoutingInput(plan);
    return kind === "full"
      ? { input }
      : { input, previous: { routes: plan.routes, segments: plan.segments } };
  };

  const cancel = () => {
    client.cancel();
    pendingFrom = null;
    routing.setState({ running: false });
  };

  const start = async (plan: Plan, kind: RunKind) => {
    pendingFrom = plan;
    routing.setState({ running: true });
    const result = await client.run(jobFor(plan, kind));
    // Superseded, cancelled or failed: a newer run (or none) owns the state now.
    if (result === null || pendingFrom !== plan) return;
    pendingFrom = null;
    folding = true;
    let saved: Plan | null;
    try {
      saved = session
        .getState()
        .foldIntoStep(plan, { type: "setRoutes", routes: result.routes, segments: result.segments });
    } finally {
      folding = false;
    }
    if (saved === null) {
      routing.setState({ running: false });
      return;
    }
    results.set(saved, result);
    routing.setState({ running: false, result, resultPlan: saved });
  };

  const unsubscribe = session.subscribe((s, prev) => {
    if (folding) return;
    if (s.project !== prev.project) {
      cancel();
      routing.setState({ result: null, resultPlan: null });
      if (s.plan !== null) void start(s.plan, "missing");
      return;
    }
    const plan = s.plan;
    if (plan === null || s.history === null || s.history.gestureBase !== null) return;
    if (s.editCount !== prev.editCount) {
      void start(plan, "full");
      return;
    }
    if (plan === prev.plan || plan === pendingFrom) return;
    const known = results.get(plan);
    if (known === undefined) {
      void start(plan, "missing");
      return;
    }
    cancel();
    routing.setState({ result: known, resultPlan: plan });
  });

  const opened = session.getState().plan;
  if (opened !== null) void start(opened, "missing");

  return () => {
    unsubscribe();
    client.dispose();
  };
}
