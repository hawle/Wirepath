import {
  applyEdit,
  buildRoutingInput,
  compareIds,
  rerouteScope,
  type Plan,
  type PreviousRoutes,
  type RoutingInput,
  type RoutingResult,
} from "@wirepath/engine";
import type { createSessionStore } from "../session/store.ts";
import type { RoutingClient } from "./client.ts";
import type { RoutingJob } from "./protocol.ts";
import { shareDerivedWarnings } from "../warnings/useWarnings.ts";
import { whenRouted, type RoutingState, type RoutingStore } from "./routingStore.ts";

type SessionStore = ReturnType<typeof createSessionStore>;

/**
 * What a run routes: after an edit, the cables it affected (or every cable when the engine says a
 * full route); or only the cables with no saved Route.
 */
type RunKind = "edit" | "missing";

/** What a Plan's Routes were worked out from: the routing input, and the Routes it gave. */
interface Basis {
  readonly input: RoutingInput;
  readonly previous: PreviousRoutes;
}

/**
 * The Routes to save after a "missing" run: every saved Route as it is, plus the new ones for the
 * cables that had none (PRD #172: "saved routes stay; only cables with no saved Route are routed").
 * `route()` with previous Routes may route a kept one again when it cannot walk it back onto the
 * graph; that must not change a project just by opening it.
 */
function keepSaved(plan: Plan, result: RoutingResult): Pick<RoutingResult, "routes" | "routeLegs"> {
  const savedCables = new Set(plan.routes.map((r) => r.cableId));
  const added = result.routes.filter((r) => !savedCables.has(r.cableId));
  const addedIds = new Set(added.map((r) => r.id));
  const routes = [...plan.routes, ...added].sort((a, b) => compareIds(a.cableId, b.cableId));
  const order = new Map(routes.map((r, i) => [r.id, i]));
  const routeLegs = [...plan.routeLegs, ...result.routeLegs.filter((s) => addedIds.has(s.routeId))].sort(
    (a, b) => order.get(a.routeId)! - order.get(b.routeId)!,
  );
  return { routes, routeLegs };
}

/**
 * Keep the Plan's Routes in step with the Plan, routing in the Worker (PRD #172 "Incremental
 * re-route", "Worker"):
 *
 * - **After a committed edit** (on release, never during a gesture) only the cables the edit
 *   affected re-route, against the others' kept Routes. The engine's `rerouteScope` compares the
 *   routing input the Plan's Routes were worked out from (its Basis) with the edited one, and may
 *   ask for a full route instead, which applies directly. Either way the Routes are saved by a
 *   `setRoutes` edit folded into that edit's undo step (`foldIntoStep`).
 * - While a run is under way, `routing.affected` names the cables it re-routes (drawn dimmed).
 * - **When a project opens, or the Plan is replaced otherwise** (Undo, Redo, a Snapshot restored)
 *   saved Routes stay; only the cables with no saved Route are routed. A Plan whose result is
 *   already known (an Undo back to it) needs no run at all.
 * - A newer run supersedes the one under way, and an Undo before the result arrives cancels it.
 *   A Plan whose edit run never arrived runs that edit's run again when it is shown again (Redo).
 *
 * Returns the function that disconnects it.
 */
export function connectRouting(
  session: SessionStore,
  client: RoutingClient,
  routing: RoutingStore,
): () => void {
  const results = new WeakMap<Plan, RoutingResult>();
  /** Plans an edit made whose run never arrived (superseded, or undone first): they run again when shown again. */
  const unrouted = new WeakSet<Plan>();
  /**
   * Each Plan's Basis. A Plan an edit made carries the Basis of the Plan it was made from, until
   * its own result arrives; so a superseded edit's changes count for the next edit too.
   */
  const bases = new WeakMap<Plan, Basis>();
  /** Each Plan's routing input, built once. */
  const inputs = new WeakMap<Plan, RoutingInput>();
  const inputOf = (plan: Plan) => {
    let input = inputs.get(plan);
    if (input === undefined) inputs.set(plan, (input = buildRoutingInput(plan)));
    return input;
  };
  const savedBasis = (plan: Plan): Basis => ({
    input: inputOf(plan),
    previous: { routes: plan.routes, routeLegs: plan.routeLegs },
  });
  /** The run under way, and the Plan it routes. */
  let pending: { readonly plan: Plan } | null = null;
  /** A result is being folded in: that Plan change is ours. */
  let folding = false;

  const jobFor = (plan: Plan, kind: RunKind): RoutingJob => {
    const input = inputOf(plan);
    const previous = { routes: plan.routes, routeLegs: plan.routeLegs };
    if (kind === "missing") return { input, previous };
    const basis = bases.get(plan);
    if (basis === undefined) return { input };
    const scope = rerouteScope(basis.input, input, basis.previous);
    return scope.kind === "full" ? { input } : { input, previous, affected: scope.affected };
  };

  /** Show a result: the one it replaces becomes the summary's "previous". */
  const publish = (result: RoutingResult, resultPlan: Plan, extra: Partial<RoutingState> = {}) =>
    routing.setState((s) => ({
      result,
      resultPlan,
      ...(s.result === null || s.result === result ? {} : { previousSummary: s.result.summary }),
      ...extra,
    }));
  const dropPreview = () => {
    const s = routing.getState();
    if (s.proposal !== null || s.optimizing || s.noBetter)
      routing.setState({ proposal: null, optimizing: false, noBetter: false });
  };

  const idle = () => routing.setState({ running: false, affected: [] });
  const cancel = () => {
    client.cancel();
    pending = null;
    idle();
  };

  const start = async (plan: Plan, kind: RunKind) => {
    const run = { plan };
    pending = run;
    if (kind === "edit") unrouted.add(plan);
    // Saved Routes belong to the Plan they were saved with, so an edit before this run's result is incremental too.
    else if (!bases.has(plan)) bases.set(plan, savedBasis(plan));
    const job = jobFor(plan, kind);
    const routed = new Set(plan.routes.map((r) => r.cableId));
    const affected =
      job.previous === undefined
        ? plan.cables.map((c) => c.id)
        : (job.affected ?? plan.cables.filter((c) => !routed.has(c.id)).map((c) => c.id));
    routing.setState({ running: true, affected });
    const result = await client.run(job);
    // Superseded or cancelled: a newer run (or none) owns the state now.
    if (pending !== run) return;
    pending = null;
    if (result === null) {
      // The Worker failed.
      idle();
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
      idle();
      return;
    }
    shareDerivedWarnings(saved, plan);
    unrouted.delete(plan);
    results.set(saved, result);
    bases.set(saved, { input: job.input, previous: { routes: saved.routes, routeLegs: saved.routeLegs } });
    publish(result, saved, { running: false, affected: [] });
  };

  const unsubscribe = session.subscribe((s, prev) => {
    if (folding) return;
    // Any Plan edit (or Undo, a Snapshot, a project opening) discards the Re-optimize preview.
    if (s.plan !== prev.plan) dropPreview();
    if (s.project !== prev.project) {
      cancel();
      routing.setState({ result: null, resultPlan: null, previousSummary: null });
      if (s.plan !== null) void start(s.plan, "missing");
      return;
    }
    const plan = s.plan;
    if (plan === null || s.history === null || s.history.gestureBase !== null) return;
    if (s.editCount !== prev.editCount) {
      // The Plan the edit was made from is the newest undo step.
      const from = s.history.past.at(-1);
      const basis = from === undefined ? undefined : bases.get(from);
      if (basis !== undefined) bases.set(plan, basis);
      void start(plan, "edit");
      return;
    }
    if (plan === prev.plan || plan === pending?.plan) return;
    const known = results.get(plan);
    if (known === undefined) {
      void start(plan, unrouted.has(plan) ? "edit" : "missing");
      return;
    }
    cancel();
    publish(known, plan);
  });

  /**
   * Re-optimize: every Circuit group split again from scratch (the engine's `resplitCircuits`),
   * then a full route keeping Waypoints and boxes (they are in the routing input). A proposal when
   * the split changed the Cables, or else when the routes are cheaper.
   */
  const reoptimize = async () => {
    const plan = session.getState().plan;
    const { running, optimizing, result: current, resultPlan } = routing.getState();
    if (plan === null || running || optimizing || current === null || resultPlan !== plan) return;
    routing.setState({ optimizing: true, noBetter: false, proposal: null });
    const resplit = applyEdit(plan, { type: "resplitCircuits" });
    const split = resplit === plan ? null : resplit;
    const result = await client.run({ input: inputOf(split ?? plan) });
    // An edit (or Undo) meanwhile superseded the run and discarded the preview.
    if (session.getState().plan !== plan || !routing.getState().optimizing) return;
    routing.setState({ optimizing: false });
    if (result === null) return;
    if (split !== null || result.cost < current.cost) routing.setState({ proposal: { result, plan, split } });
    else routing.setState({ noBetter: true });
  };
  /** Accept: the proposal's split and Routes become the Plan's, as one undo step of their own. */
  const acceptProposal = () => {
    const { proposal } = routing.getState();
    const plan = session.getState().plan;
    if (proposal === null) return;
    if (plan !== proposal.plan) return dropPreview();
    folding = true;
    let failed: string | null;
    const setRoutes = {
      type: "setRoutes",
      routes: proposal.result.routes,
      routeLegs: proposal.result.routeLegs,
    } as const;
    try {
      // The split and its routes are one undo step.
      failed = session
        .getState()
        .applyEdit(
          proposal.split === null
            ? setRoutes
            : { type: "batch", edits: [{ type: "resplitCircuits" }, setRoutes] },
        );
    } finally {
      folding = false;
    }
    const saved = session.getState().plan;
    if (failed !== null || saved === null || saved === plan) return dropPreview();
    shareDerivedWarnings(saved, plan);
    results.set(saved, proposal.result);
    bases.set(saved, {
      input: inputOf(proposal.split ?? plan),
      previous: { routes: saved.routes, routeLegs: saved.routeLegs },
    });
    publish(proposal.result, saved, { proposal: null, noBetter: false, optimizing: false });
  };
  routing.setState({
    reoptimize: () => void reoptimize(),
    acceptProposal,
    discardProposal: dropPreview,
  });

  const opened = session.getState().plan;
  if (opened !== null) void start(opened, "missing");
  session.getState().setUntilRouted(() => whenRouted(routing));

  return () => {
    session.getState().setUntilRouted(() => Promise.resolve());
    routing.setState({
      reoptimize: () => {},
      acceptProposal: () => {},
      discardProposal: () => routing.setState({ proposal: null }),
    });
    unsubscribe();
    client.dispose();
  };
}
