import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  supplyPath,
  switchLinks,
  type Plan,
  type Project,
  type RoutingResult,
} from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DevicesLayer } from "../devices/DevicesLayer.tsx";
import { SupplyPathVeil } from "../canvas/IsolateVeil.tsx";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { IsolateToggle } from "../workbench/bottomDrawer/IsolateToggle.tsx";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { litCables } from "./routePick.ts";
import { routingStore } from "./routingStore.ts";

let sample: Project;
let routed: Plan;
let result: RoutingResult;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs });
}, 20_000);

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
  routingStore.setState({ routesOn: true, result, resultPlan: routed, running: false });
  routingStore.getState().clearPick();
});

function App() {
  return (
    <TooltipProvider>
      <IsolateToggle />
      <Inspector />
      <svg>
        <SupplyPathVeil />
        <DevicesLayer plan={routed} levelId={levelId()} scale={0.1} />
      </svg>
    </TooltipProvider>
  );
}

const switchedLight = () =>
  routed.devices.find((d) => [...switchLinks(routed).values()].some((l) => l.lightIds.includes(d.id)))!;
const direct = () =>
  routed.devices.find((d) => routed.cables.some((c) => c.kind === "direct" && c.to === d.id))!;
const socket = () =>
  routed.devices.find(
    (d) =>
      routed.catalog.deviceTypes.find((x) => x.id === d.type)?.kind === "socket" &&
      supplyPath(routed, d.id).length > 2,
  )!;
const levelId = () => routed.spaces.find((s) => s.id === socket().spaceId)!.levelId;
const select = (id: string) => act(() => state().select([{ kind: "device", id }]));
const isolateButton = () => screen.getByRole("button", { name: /^Isolate/ });
const panel = () => screen.getByRole("region", { name: "Supply path" });
const rows = () => within(panel()).getAllByRole("button", { name: /→/ });

describe("Isolate a device's Supply path", () => {
  it("lists a socket's Supply path in order, headed by its ends, cable count and length", async () => {
    const device = socket();
    select(device.id);
    render(<App />);
    await userEvent.click(isolateButton());
    expect(layoutStore.getState().isolate).toEqual({ kind: "supply-path", deviceId: device.id });
    expect(screen.getByRole("button", { name: /^Isolated: supply of Socket/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const ids = supplyPath(routed, device.id);
    expect(screen.getByRole("heading", { name: "Supply path" })).toBeInTheDocument();
    expect(panel()).toHaveTextContent(
      new RegExp(`Main board → Socket · .+ · ${ids.length} cables · \\d+(\\.\\d)? m`),
    );
    expect(rows().map((r) => r.getAttribute("data-cable-row"))).toEqual(ids);
    expect(rows()[0]).toHaveTextContent("Feeder");
    expect(screen.getByTestId("supply-path-veil")).toBeInTheDocument();
  });

  it("fades the devices off the path in 2D and keeps the path's ends clear", async () => {
    const device = socket();
    select(device.id);
    const { container } = render(<App />);
    const glyph = (id: string) => container.querySelector(`[data-device="${id}"]`)!.parentElement!;
    expect(container.querySelectorAll("[data-faded]")).toHaveLength(0);
    await userEvent.click(isolateButton());
    const onPath = new Set(
      supplyPath(routed, device.id).flatMap((id) => {
        const c = routed.cables.find((x) => x.id === id)!;
        return [c.from, c.to];
      }),
    );
    expect(glyph(device.id)).not.toHaveAttribute("data-faded");
    const drawn = [...container.querySelectorAll("[data-device]")].map((g) => g.getAttribute("data-device")!);
    const off = drawn.filter((id) => !onPath.has(id));
    expect(off.length).toBeGreaterThan(0);
    for (const id of off) expect(glyph(id)).toHaveAttribute("data-faded");
    for (const id of drawn.filter((id) => onPath.has(id)))
      expect(glyph(id)).not.toHaveAttribute("data-faded");
  });

  it("adds the cable to each switch for a light, after its own chain", async () => {
    const light = switchedLight();
    select(light.id);
    render(<App />);
    await userEvent.click(isolateButton());
    const ids = supplyPath(routed, light.id);
    expect(rows().map((r) => r.getAttribute("data-cable-row"))).toEqual(ids);
    expect(within(panel()).getAllByText("Switch cable").length).toBeGreaterThan(0);
  });

  it("is one cable for a direct device", async () => {
    const device = direct();
    select(device.id);
    render(<App />);
    await userEvent.click(isolateButton());
    expect(rows()).toHaveLength(1);
    expect(panel()).toHaveTextContent("Main board → ");
    expect(panel()).toHaveTextContent("· 1 cable ·");
    expect(rows()[0]).toHaveTextContent("Direct connection");
  });

  it("lights the Supply path's cables and fades the rest, until a row is hovered", () => {
    const device = socket();
    const ids = supplyPath(routed, device.id);
    const light = { picked: null, isolatedCable: null, hoverCable: null, supply: ids };
    expect(litCables(routed, result, light)).toEqual(new Set(ids));
    expect(litCables(routed, result, { ...light, hoverCable: ids[1]! })).toEqual(new Set([ids[1]]));
    expect(litCables(routed, result, { ...light, supply: null })).toBeNull();
  });

  it("Show all ends it", async () => {
    select(socket().id);
    render(<App />);
    await userEvent.click(isolateButton());
    await userEvent.click(within(panel()).getByRole("button", { name: "Show all" }));
    expect(layoutStore.getState().isolate).toBeNull();
    expect(screen.queryByRole("region", { name: "Supply path" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("supply-path-veil")).not.toBeInTheDocument();
  });

  it("is disabled while Routes is off, and a tooltip says why", async () => {
    act(() => routingStore.getState().setRoutesOn(false));
    select(socket().id);
    render(<App />);
    expect(isolateButton()).toBeDisabled();
    await userEvent.hover(isolateButton().parentElement!);
    expect(await screen.findByText("Turn on Routes to isolate a Supply path")).toBeInTheDocument();
  });

  it("ends when Routes goes off", async () => {
    select(socket().id);
    render(<App />);
    await userEvent.click(isolateButton());
    act(() => routingStore.getState().setRoutesOn(false));
    expect(layoutStore.getState().isolate).toBeNull();
    expect(screen.queryByRole("region", { name: "Supply path" })).not.toBeInTheDocument();
  });

  it("offers the device's room from the ▴ menu", async () => {
    select(socket().id);
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "What to isolate" }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: /^Room/ }));
    await userEvent.click(isolateButton());
    expect(layoutStore.getState().isolate).toMatchObject({ kind: "room" });
    expect(screen.queryByRole("region", { name: "Supply path" })).not.toBeInTheDocument();
  });
});
