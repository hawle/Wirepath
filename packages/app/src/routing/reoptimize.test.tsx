import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  type Project,
  type RoutingResult,
  type RoutingSummary,
} from "@wirepath/engine";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { createRoutingClient } from "./client.ts";
import { connectRouting } from "./connect.ts";
import type { RoutingWorker, WorkerReply, WorkerRequest } from "./protocol.ts";
import { Reoptimize } from "./Reoptimize.tsx";
import { RouteSummary } from "./RouteSummary.tsx";
import { RoutingStatus } from "./RoutingStatus.tsx";
import { routingStore } from "./routingStore.ts";

/** A Worker the test answers by hand: the real router, or a made-up result. */
class FakeWorker implements RoutingWorker {
  sent: WorkerRequest[] = [];
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  postMessage(request: WorkerRequest) {
    this.sent.push(request);
  }
  terminate() {}
  answer(change: (r: RoutingResult) => RoutingResult = (r) => r) {
    const { generation, job } = this.sent.at(-1)!;
    const result = change(route(job.input, job.previous, job.affected));
    this.onmessage?.({ data: { generation, result } } as MessageEvent<WorkerReply>);
  }
}

let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
}, 20_000);

let workers: FakeWorker[];
let disconnect: () => void;
const worker = () => workers.at(-1)!;
const settled = () => new Promise((r) => setTimeout(r, 0));
const state = () => sessionStore.getState();

beforeEach(async () => {
  workers = [];
  state().closeProject();
  routingStore.setState({ routesOn: true, result: null, resultPlan: null, previousSummary: null });
  disconnect = connectRouting(
    sessionStore,
    createRoutingClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    }),
    routingStore,
  );
  state().openProject(sample);
  worker().answer();
  await settled();
}, 20_000);
afterEach(() => disconnect());

/** The sample's first routing result, with its summary changed. */
const withSummary = (change: Partial<RoutingSummary>) => (r: RoutingResult) => ({
  ...r,
  summary: { ...r.summary, ...change },
});
/** A full route the router would call cheaper than the result on screen: 12.4 m shorter, 3 Drill points fewer. */
const cheaper = (r: RoutingResult): RoutingResult => {
  const current = routingStore.getState().result!;
  return {
    ...r,
    cost: current.cost - 1,
    summary: {
      ...current.summary,
      totalLengthMm: current.summary.totalLengthMm - 12_400,
      drillPointCount: current.summary.drillPointCount - 3,
    },
  };
};

function renderBar() {
  return render(
    <TooltipProvider>
      <RouteSummary />
      <Reoptimize />
      <RoutingStatus />
    </TooltipProvider>,
  );
}
const rename = (name: string) => state().applyEdit({ type: "setProjectName", name });
const reoptimize = async () => {
  await userEvent.click(screen.getByRole("button", { name: /Re-optimize/ }));
  worker();
};

describe("Route summary", () => {
  it("shows length, Drill points and Trunk share, and No route found only above zero", () => {
    renderBar();
    const summary = screen.getByRole("group", { name: "Route summary" });
    const { summary: s } = routingStore.getState().result!;
    expect(summary).toHaveTextContent(/^\d+(\.\d)? m·\d+ drills·\d+% trunk/);
    expect(summary).toHaveTextContent(`${s.drillPointCount} drills`);
    // The sample has one cable with no route (the detached Garage Feeder).
    expect(summary).toHaveTextContent(`${s.noRouteCount} no route`);
    act(() => {
      routingStore.setState({
        result: { ...routingStore.getState().result!, summary: { ...s, noRouteCount: 0 } },
      });
    });
    expect(summary).not.toHaveTextContent("no route");
  });

  it("shows no change for the first result, then the length's change since the previous one", async () => {
    renderBar();
    const summary = screen.getByRole("group", { name: "Route summary" });
    expect(summary.querySelector("[data-change]")).toBeNull();
    const before = routingStore.getState().result!.summary;
    rename("A");
    worker().answer(withSummary({ totalLengthMm: before.totalLengthMm - 4_000 }));
    await act(settled);
    expect(summary.querySelector("[data-change]")).toHaveTextContent("−4 m");
  });

  it("has the full text, with the changes, in a tooltip", async () => {
    renderBar();
    const before = routingStore.getState().result!.summary;
    rename("A");
    worker().answer(
      withSummary({
        totalLengthMm: before.totalLengthMm - 4_000,
        drillPointCount: before.drillPointCount - 2,
      }),
    );
    await act(settled);
    await userEvent.hover(screen.getByRole("group", { name: "Route summary" }));
    const tip = await screen.findByText(/^Route summary: .* cable, .* Drill points/);
    expect(tip).toHaveTextContent(
      /of attic cable in Trunk areas.*Since the previous result: −4 m cable, −2 Drill points/,
    );
  });

  it("is hidden while Routes is off", () => {
    renderBar();
    act(() => routingStore.getState().setRoutesOn(false));
    expect(screen.queryByRole("group", { name: "Route summary" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Re-optimize/ })).toBeNull();
  });
});

describe("Re-optimize", () => {
  it("shows a proposal with its gain when the full route is cheaper", async () => {
    renderBar();
    await reoptimize();
    expect(screen.getByRole("button", { name: /Re-optimize/ })).toBeDisabled();
    // A full route: no previous Routes, no affected cables.
    expect(worker().sent.at(-1)!.job.previous).toBeUndefined();
    act(() => worker().answer(cheaper));
    await act(settled);
    expect(screen.getByText(/Re-optimize: −12\.4 m cable, −3 Drill points/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(routingStore.getState().proposal).not.toBeNull();
  });

  it("says 'No better routes found.' in the status bar when it is not cheaper", async () => {
    // Circuits already split and phases balanced as Re-optimize would, so only the routes can gain.
    act(() => state().commitPlan(applyEdit(state().plan!, { type: "resplitCircuits" })));
    act(() => worker().answer());
    await act(settled);
    renderBar();
    const { cost } = routingStore.getState().result!;
    await reoptimize();
    act(() => worker().answer((r) => ({ ...r, cost })));
    await act(settled);
    expect(screen.getByText("No better routes found.")).toBeInTheDocument();
    expect(routingStore.getState().proposal).toBeNull();
    expect(screen.getByRole("button", { name: /Re-optimize/ })).toBeEnabled();
  });

  it("Accept is one undo step, and Undo brings back the old routes", async () => {
    renderBar();
    const before = state().plan!;
    const old = routingStore.getState().result;
    await reoptimize();
    const proposed = cheaper(route(worker().sent.at(-1)!.job.input));
    act(() => worker().answer(() => proposed));
    await act(settled);
    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    await act(settled);
    expect(state().plan!.routes).toEqual(proposed.routes);
    expect(routingStore.getState().proposal).toBeNull();
    expect(routingStore.getState().result).toBe(proposed);
    // No further run follows the accepted Plan.
    expect(workers.length).toBe(1);
    act(() => state().undo());
    expect(state().plan).toBe(before);
    expect(state().canUndo).toBe(false);
    expect(routingStore.getState().result).toBe(old);
  });

  it("Discard keeps the old routes", async () => {
    renderBar();
    const before = state().plan!;
    await reoptimize();
    act(() => worker().answer(cheaper));
    await act(settled);
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(routingStore.getState().proposal).toBeNull();
    expect(state().plan).toBe(before);
    expect(screen.getByRole("button", { name: /Re-optimize/ })).toBeInTheDocument();
  });

  it("any Plan edit discards the preview", async () => {
    renderBar();
    await reoptimize();
    act(() => worker().answer(cheaper));
    await act(settled);
    expect(routingStore.getState().proposal).not.toBeNull();
    act(() => void rename("Edited"));
    expect(routingStore.getState().proposal).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("an edit while the full route runs drops it", async () => {
    renderBar();
    await reoptimize();
    act(() => void rename("Edited"));
    expect(routingStore.getState().optimizing).toBe(false);
    act(() => worker().answer(cheaper));
    await act(settled);
    expect(routingStore.getState().proposal).toBeNull();
  });

  it("splits every Circuit group again, and offers that even when the routes are not cheaper", async () => {
    renderBar();
    const original = state().plan!.circuits.length;
    // A limit of 2 Outlets splits the Bedrooms sockets (3); back at 6 the split stays (no merging by itself).
    const limit = (value: number | null) =>
      state().applyEdit({ type: "setRuleNumber", key: "outlets-per-circuit.maxOutletsGeneral", value });
    act(() => void limit(2));
    act(() => worker().answer());
    await act(settled);
    act(() => void limit(null));
    act(() => worker().answer());
    await act(settled);
    const before = state().plan!;
    expect(before.circuits.length).toBeGreaterThan(original);

    const { cost } = routingStore.getState().result!;
    await reoptimize();
    // The full route is of the Plan split again: its cables, not the current ones.
    const job = worker().sent.at(-1)!.job;
    expect(job.previous).toBeUndefined();
    expect(job.input).toEqual(buildRoutingInput(applyEdit(before, { type: "resplitCircuits" })));
    expect(job.input).not.toEqual(buildRoutingInput(before));
    act(() => worker().answer((r) => ({ ...r, cost })));
    await act(settled);
    expect(routingStore.getState().proposal!.split).not.toBeNull();
    expect(screen.getByText("Circuits split and phases balanced again")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    await act(settled);
    expect(state().plan!.circuits.length).toBe(original);
    // The split's routes, every one for a cable of the split Plan.
    const cables = new Set(state().plan!.cables.map((c) => c.id));
    expect(state().plan!.routes.length).toBeGreaterThan(0);
    expect(state().plan!.routes.every((r) => cables.has(r.cableId))).toBe(true);
    act(() => state().undo());
    expect(state().plan).toBe(before);
  });
});
