import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  type Plan,
  type Project,
  type RoutingResult,
} from "@wirepath/engine";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { circuitColors } from "../circuits/colors.ts";
import { sessionStore } from "../session/store.ts";
import { routingStore } from "./routingStore.ts";
import { RoutesToggle } from "./RoutesToggle.tsx";
import { StatusBar } from "../workbench/StatusBar.tsx";

let sample: Project;
let routed: Plan;
let result: RoutingResult;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(
        private callback: (entries: { contentRect: { width: number; height: number } }[]) => void,
      ) {}
      observe() {
        this.callback([{ contentRect: { width: 1000, height: 800 } }]);
      }
      disconnect() {}
    },
  );
}, 20_000);

const state = () => sessionStore.getState();

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
  routingStore.setState({ routesOn: true, result, resultPlan: routed, running: false, affected: [] });
});

const layer = () => document.querySelector("[data-routes-layer]");
/** The straight Feeder lines, from the board to a Circuit's first box. */
const feederLines = () => screen.queryAllByRole("img", { name: /^Feeder from the board/ });
const deviceOnL1 = () => routed.circuits.find((c) => c.label === "L1")!.deviceIds[0]!;

describe("Routes in 2D", () => {
  it("draws every routed cable in its Circuit's colour, with Drill points and the Crossing", () => {
    render(<PlanCanvas />);
    const drawn = layer()!;
    const colors = new Set([...drawn.querySelectorAll("[data-cable]")].map((l) => l.getAttribute("stroke")));
    const expected = new Set(
      routed.cables
        .filter((c) => routed.routes.some((r) => r.cableId === c.id))
        .map((c) => circuitColors(routed).get(c.circuitId)),
    );
    expect(colors).toEqual(expected);
    expect(drawn.querySelectorAll("[data-drill-point]")).toHaveLength(
      result.drillPoints.filter((d) => d.kind === "wall" || d.surfaceId === "level-1").length,
    );
    expect(screen.getByText(`Crossing · ${result.crossings[0]!.cableIds.length}`)).toBeInTheDocument();
  });

  it("draws attic runs solid and wall-zone runs dashed", () => {
    render(<PlanCanvas />);
    const lines = [...layer()!.querySelectorAll("[data-cable]")];
    const attic = lines.filter((l) => l.getAttribute("data-kind") === "attic");
    const wall = lines.filter((l) => l.getAttribute("data-kind") === "wall");
    expect(attic.length).toBeGreaterThan(0);
    expect(wall.length).toBeGreaterThan(0);
    expect(attic.every((l) => !l.hasAttribute("stroke-dasharray"))).toBe(true);
    expect(wall.every((l) => l.hasAttribute("stroke-dasharray"))).toBe(true);
  });

  it("draws a Re-optimize proposal over the current routes, which dim", () => {
    routingStore.setState({ proposal: { result, plan: routed, split: null } });
    render(<PlanCanvas />);
    const layers = [...document.querySelectorAll("[data-routes-layer]")];
    expect(layers.map((l) => l.getAttribute("data-routes-layer"))).toEqual(["", "preview"]);
    const [current, proposed] = layers as [Element, Element];
    const cables = (g: Element) => [...g.querySelectorAll("[data-cable]")];
    expect(cables(current).length).toBeGreaterThan(0);
    expect(cables(current).every((c) => c.hasAttribute("data-rerouting"))).toBe(true);
    expect(cables(proposed).length).toBe(cables(current).length);
    expect(cables(proposed).some((c) => c.hasAttribute("data-rerouting"))).toBe(false);
    routingStore.setState({ proposal: null });
  });

  it("keeps devices on top of the routes", () => {
    render(<PlanCanvas />);
    const devices = document.querySelector("[data-devices]")!;
    expect(layer()!.compareDocumentPosition(devices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the Routes toggle hides the routes, and brings back the straight box-to-box lines", async () => {
    render(
      <>
        <RoutesToggle />
        <PlanCanvas />
      </>,
    );
    act(() => state().select([{ kind: "device", id: deviceOnL1() }]));
    const toggle = screen.getByRole("button", { name: "Routes" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    // Routes on: the real routes replace the straight lines.
    expect(layer()).not.toBeNull();
    expect(feederLines()).toHaveLength(0);

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(layer()).toBeNull();
    expect(feederLines()).toHaveLength(1);

    await userEvent.click(toggle);
    expect(layer()).not.toBeNull();
    expect(feederLines()).toHaveLength(0);
  });

  it("dims the old routes of the cables being re-routed, and only while the run is under way", () => {
    const [first, second] = routed.routes.map((r) => r.cableId);
    render(<PlanCanvas />);
    const dimmed = () =>
      new Set(
        [...layer()!.querySelectorAll("[data-cable][data-rerouting]")].map((l) =>
          l.getAttribute("data-cable"),
        ),
      );
    expect(dimmed()).toEqual(new Set());
    act(() => routingStore.setState({ running: true, affected: [first!] }));
    expect(dimmed()).toEqual(new Set([first]));
    // Still drawn, the others at full strength.
    expect(layer()!.querySelector(`[data-cable="${second}"]:not([data-rerouting])`)).not.toBeNull();
    act(() => routingStore.setState({ running: false, affected: [] }));
    expect(dimmed()).toEqual(new Set());
  });
});

describe("Routing… in the status bar", () => {
  it("shows while a run is under way", () => {
    render(<StatusBar />);
    expect(screen.queryByText("Routing…")).toBeNull();
    act(() => routingStore.setState({ running: true, affected: [] }));
    expect(screen.getByText("Routing…")).toBeInTheDocument();
    act(() => routingStore.setState({ running: false }));
    expect(screen.queryByText("Routing…")).toBeNull();
  });
});
