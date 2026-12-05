import { buildRoutingInput, compareIds, type Plan, type RoutingResult } from "@wirepath/engine";
import type { createSessionStore } from "../session/store.ts";
import type { RoutingClient } from "./client.ts";
import type { RoutingJob } from "./protocol.ts";
import { shareDerivedWarnings } from "../warnings/useWarnings.ts";
import type { RoutingStore } from "./routingStore.ts";

type SessionStore = ReturnType<typeof createSessionStore>;

/** What a run routes: every cable (after an edit), or only the cables with no saved Route. */
type RunKind = "full" | "missing";

/**
 * The Routes to save after a "missing" run: every saved Route as it is, plus the new ones for the
 * cables that had none (PRD #172: "saved routes stay; only cables with no saved Route are routed").
 * `route()` with previous Routes may route a kept one again when it cannot walk it back onto the
 * graph; that must not change a project just by opening it.
 */
function keepSaved(plan: Plan, result: RoutingResult): Pick<RoutingResult, "routes" | "segments"> {
  const savedCables = new Set(plan.routes.map((r) => r.cableId));
  const added = result.routes.filter((r) => !savedCables.has(r.cableId));
  const addedIds = new Set(added.map((r) => r.id));
  const routes = [...plan.routes, ...added].sort((a, b) => compareIds(a.cableId, b.cableId));
  const order = new Map(routes.map((r, i) => [r.id, i]));
  const segments = [...plan.segments, ...result.segments.filter((s) => addedIds.has(s.routeId))].sort(
    (a, b) => order.get(a.routeId)! - order.get(b.routeId)!,
  );
  return { routes, segments };
}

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
 *   A Plan whose full route never arrived gets a full route when it is shown again (Undo, Redo).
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
  /** Plans an edit made whose full route never arrived (superseded, or undone first): they get one when shown again. */
  const unrouted = new WeakSet<Plan>();
  /** The run under way, and the Plan it routes. */
  let pending: { readonly plan: Plan } | null = null;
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
    pending = null;
    routing.setState({ running: false });
  };

  const start = async (plan: Plan, kind: RunKind) => {
    const run = { plan };
    pending = run;
    if (kind === "full") unrouted.add(plan);
    routing.setState({ running: true });
    const result = await client.run(jobFor(plan, kind));
    // Superseded or cancelled: a newer run (or none) owns the state now.
    if (pending !== run) return;
    pending = null;
    if (result === null) {
      // The Worker failed.
      routing.setState({ running: false });
      return;
    }
    folding = true;
    let saved: Plan | null;
    try {
      saved = session.getState().foldIntoStep(
        plan,
        { type: "setRoutes", ...(kind === "full" ? result : keepSaved(plan, result)) },
        // Routes worked out again for a saved Plan (just opened) are not unsaved work.
        { keepsSaved: kind === "missing" },
      );
    } finally {
      folding = false;
    }
    if (saved === null) {
      routing.setState({ running: false });
      return;
    }
    shareDerivedWarnings(saved, plan);
    unrouted.delete(plan);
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
    if (plan === prev.plan || plan === pending?.plan) return;
    const known = results.get(plan);
    if (known === undefined) {
      void start(plan, unrouted.has(plan) ? "full" : "missing");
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
