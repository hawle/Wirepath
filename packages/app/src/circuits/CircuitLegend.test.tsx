import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  type Plan,
  type Project,
} from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { circuitShown, routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CircuitLegend, CircuitsPeekLine } from "./CircuitLegend.tsx";
import { circuitLegend } from "./legend.ts";
import { circuitColors } from "./colors.ts";

let routed: Plan;
let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  const result = route(buildRoutingInput(sample.plan));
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

beforeEach(() => {
  sessionStore.getState().closeProject();
  sessionStore.getState().openProject(sample);
  sessionStore.getState().commitPlan(routed);
  routingStore.setState({ routesOn: true, result: null, resultPlan: null, running: false });
  routingStore.getState().resetLegend();
  resetLayout();
});

const total = () => circuitLegend(routed).all.length;
const summary = () => screen.getByTestId("legend-summary").textContent;
const row = (code: string) => screen.getByRole("button", { name: new RegExp(`^${code}(?!\\d)`) });

describe("the legend model", () => {
  it("lists every Circuit in board order with code, name, colour and cable count, in three columns", () => {
    const legend = circuitLegend(routed);
    expect(legend.all.length).toBeGreaterThan(3);
    const colors = circuitColors(routed);
    for (const e of legend.all) {
      expect(e.color).toBe(colors.get(e.id));
      expect(e.cables).toBe(routed.cables.filter((c) => c.circuitId === e.id).length);
    }
    expect(legend.lights.every((e) => e.code.startsWith("L"))).toBe(true);
    expect(legend.sockets.every((e) => e.code.startsWith("S"))).toBe(true);
    expect(legend.appliances.every((e) => e.code.startsWith("D"))).toBe(true);
    expect(legend.lights.length + legend.sockets.length + legend.appliances.length).toBe(legend.all.length);
  });
});

describe("the peek line", () => {
  it("says all Circuits are shown, then how many of them", () => {
    render(<CircuitsPeekLine />);
    expect(summary()).toBe(`all ${total()} shown`);
    const first = circuitLegend(routed).all[0]!.id;
    act(() => routingStore.getState().toggleCircuit(first));
    expect(summary()).toBe(`${total() - 1} of ${total()} shown`);
  });

  it("opens and closes the drawer on a click", async () => {
    render(<CircuitsPeekLine />);
    await userEvent.click(screen.getByRole("button", { name: "Circuits" }));
    expect(layoutStore.getState().drawerOpen).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Circuits" }));
    expect(layoutStore.getState().drawerOpen).toBe(false);
  });

  it("asks for Routes while Routes is off", () => {
    routingStore.getState().setRoutesOn(false);
    render(<CircuitsPeekLine />);
    expect(screen.getByText(/Turn on Routes/)).toBeInTheDocument();
  });
});

describe("the legend", () => {
  it("shows three columns with a row per Circuit", () => {
    render(<CircuitLegend />);
    const lights = within(document.querySelector("[data-column=lights]") as HTMLElement);
    const first = circuitLegend(routed).lights[0]!;
    const button = lights.getByRole("button", { name: new RegExp(`^${first.code}(?!\\d)`) });
    expect(button).toHaveTextContent(first.name);
    expect(button).toHaveTextContent(`${first.cables} cable`);
    expect(document.querySelector("[data-column=sockets]")).toBeInTheDocument();
    expect(document.querySelector("[data-column=appliances]")).toBeInTheDocument();
  });

  it("hides a Circuit on a click and shows it on the next", async () => {
    render(<CircuitLegend />);
    const e = circuitLegend(routed).all[0]!;
    await userEvent.click(row(e.code));
    expect(circuitShown(routingStore.getState(), e.id)).toBe(false);
    expect(row(e.code)).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(row(e.code));
    expect(circuitShown(routingStore.getState(), e.id)).toBe(true);
  });

  it("shows only one Circuit on a double-click", async () => {
    render(<CircuitLegend />);
    const all = circuitLegend(routed).all;
    await userEvent.dblClick(row(all[1]!.code));
    const state = routingStore.getState();
    expect(all.filter((e) => circuitShown(state, e.id)).map((e) => e.id)).toEqual([all[1]!.id]);
  });

  it("hides all and shows all", async () => {
    render(<CircuitLegend />);
    await userEvent.click(screen.getByRole("button", { name: "Hide all" }));
    expect(routingStore.getState().hiddenCircuits).toHaveLength(total());
    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(routingStore.getState().hiddenCircuits).toHaveLength(0);
  });

  it("lights a Circuit while the pointer is over its row", async () => {
    render(<CircuitLegend />);
    const e = circuitLegend(routed).all[0]!;
    await userEvent.hover(row(e.code));
    expect(routingStore.getState().hoverCircuit).toBe(e.id);
    await userEvent.unhover(row(e.code));
    expect(routingStore.getState().hoverCircuit).toBeNull();
  });
});

describe("on the plan", () => {
  const layer = () => document.querySelector("[data-routes-layer]")!;
  const circuitOf = (cableId: string) => routed.cables.find((c) => c.id === cableId)!.circuitId;
  const drawn = () =>
    new Set(
      [...layer().querySelectorAll("[data-cable]")].map((p) => circuitOf(p.getAttribute("data-cable")!)),
    );
  const renderPlan = () =>
    render(
      <TooltipProvider>
        <PlanCanvas />
      </TooltipProvider>,
    );

  it("draws no cable of a hidden Circuit", () => {
    renderPlan();
    const before = drawn();
    expect(before.size).toBeGreaterThan(1);
    const [hide] = [...before];
    act(() => routingStore.getState().toggleCircuit(hide!));
    expect(drawn().has(hide!)).toBe(false);
    expect(drawn().size).toBe(before.size - 1);
    act(() => routingStore.getState().toggleCircuit(hide!));
    expect(drawn()).toEqual(before);
  });

  it("dims the other cables while a Circuit is lit", () => {
    renderPlan();
    const [lit] = [...drawn()];
    act(() => routingStore.getState().setHoverCircuit(lit!));
    for (const p of layer().querySelectorAll("[data-cable]")) {
      const on = circuitOf(p.getAttribute("data-cable")!) === lit;
      expect(p.getAttribute("data-lit")).toBe(on ? "on" : "off");
    }
  });
});
