import {
  buildRoutingInput,
  compareIds,
  rerouteScope,
  type Plan,
  type RoutingInput,
  type RoutingResult,
} from "@wirepath/engine";
import type { createSessionStore } from "../session/store.ts";
import type { RoutingClient } from "./client.ts";
import type { RoutingJob } from "./protocol.ts";
import { shareDerivedWarnings } from "../warnings/useWarnings.ts";
import type { RoutingStore } from "./routingStore.ts";

type SessionStore = ReturnType<typeof createSessionStore>;

/**
 * What a run routes: after an edit, the cables it affected (or every cable when the engine says a
 * full route); every cable; or only the cables with no saved Route.
 */
type RunKind = "edit" | "full" | "missing";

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
 * - **After a committed edit** (on release, never during a gesture) only the cables the edit
 *   affected re-route, against the others' kept Routes. The engine's `rerouteScope` compares the
 *   routing input the Plan's Routes were worked out from with the edited one, and may ask for a
 *   full route instead, which applies directly. Either way the Routes are saved by a `setRoutes`
 *   edit folded into that edit's undo step (`foldIntoStep`).
 * - While a run is under way, `routing.affected` names the cables it re-routes (drawn dimmed).
 * - **When a project opens, or the Plan is replaced otherwise** (Undo, Redo, a Snapshot restored)
 *   saved Routes stay; only the cables with no saved Route are routed. A Plan whose result is
 *   already known (an Undo back to it) needs no run at all.
 * - A newer run supersedes the one under way, and an Undo before the result arrives cancels it.
 *   A Plan whose edit run never arrived gets a full route when it is shown again (Undo, Redo).
 *
 * Returns the function that disconnects it.
 */
export function connectRouting(
  session: SessionStore,
  client: RoutingClient,
  routing: RoutingStore,
): () => void {
  const results = new WeakMap<Plan, RoutingResult>();
  /** Plans an edit made whose run never arrived (superseded, or undone first): they get a full route when shown again. */
  const unrouted = new WeakSet<Plan>();
  /**
   * The routing input a Plan's Routes were worked out from, by the Routes array. Edits keep that
   * array as it is, so an edited Plan finds the input its Routes belong to, however many edits
   * (superseded runs included) came since.
   */
  const routedFrom = new WeakMap<Plan["routes"], RoutingInput>();
  /** Each Plan's routing input, built once. */
  const inputs = new WeakMap<Plan, RoutingInput>();
  const inputOf = (plan: Plan) => {
    let input = inputs.get(plan);
    if (input === undefined) inputs.set(plan, (input = buildRoutingInput(plan)));
    return input;
  };
  /** The run under way, and the Plan it routes. */
  let pending: { readonly plan: Plan } | null = null;
  /** A result is being folded in: that Plan change is ours. */
  let folding = false;

  const jobFor = (plan: Plan, kind: RunKind): RoutingJob => {
    const input = inputOf(plan);
    const previous = { routes: plan.routes, segments: plan.segments };
    if (kind === "missing") return { input, previous };
    const before = kind === "edit" ? routedFrom.get(plan.routes) : undefined;
    if (before === undefined) return { input };
    const scope = rerouteScope(before, input, plan);
    return scope.kind === "full" ? { input } : { input, previous, affected: scope.affected };
  };

  const cancel = () => {
    client.cancel();
    pending = null;
    routing.setState({ running: false, affected: [] });
  };

  const start = async (plan: Plan, kind: RunKind) => {
    const run = { plan };
    pending = run;
    if (kind !== "missing") unrouted.add(plan);
    const job = jobFor(plan, kind);
    const affected =
      job.previous === undefined
        ? plan.cables.map((c) => c.id)
        : (job.affected ??
          plan.cables.filter((c) => !plan.routes.some((r) => r.cableId === c.id)).map((c) => c.id));
    routing.setState({ running: true, affected });
    const result = await client.run(job);
    // Superseded or cancelled: a newer run (or none) owns the state now.
    if (pending !== run) return;
    pending = null;
    if (result === null) {
      // The Worker failed.
      routing.setState({ running: false, affected: [] });
      return;
    }
    folding = true;
    let saved: Plan | null;
    try {
      saved = session.getState().foldIntoStep(
        plan,
        { type: "setRoutes", ...(kind === "missing" ? keepSaved(plan, result) : result) },
        // Routes worked out again for a saved Plan (just opened) are not unsaved work.
        { keepsSaved: kind === "missing" },
      );
    } finally {
      folding = false;
    }
    if (saved === null) {
      routing.setState({ running: false, affected: [] });
      return;
    }
    shareDerivedWarnings(saved, plan);
    unrouted.delete(plan);
    results.set(saved, result);
    routedFrom.set(saved.routes, job.input);
    routing.setState({ running: false, affected: [], result, resultPlan: saved });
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
      void start(plan, "edit");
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
