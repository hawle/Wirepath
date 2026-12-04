import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { CircuitsPage } from "./CircuitsPage.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  state().closeProject();
  state().openProject(sample);
});

/** Show a Plan as it is, without the topology re-proposing it (as a plan file would hold it). */
const show = (plan: Plan) => state().commitPlan(plan);
const column = (name: string) => screen.getByRole("region", { name });
const card = (name: RegExp) => screen.getByRole("article", { name });
const byRoom = (el: HTMLElement) => within(el).getByRole("list", { name: "Devices by room" });
const roomRows = (el: HTMLElement) =>
  within(byRoom(el))
    .getAllByRole("listitem")
    .map((row) => row.getAttribute("aria-label"));

describe("Circuits tab", () => {
  it("lists the sample house's Circuits in three columns, Lights | Sockets | Appliances", () => {
    render(<CircuitsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Circuits" })).toBeInTheDocument();
    expect(screen.getByText("14 circuits, suggested from your devices.")).toBeInTheDocument();
    const columns = screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
    expect(columns).toEqual(["Lights", "Sockets", "Appliances", "Not on a circuit"]);
    expect(within(column("Lights")).getByText("5 circuits")).toBeInTheDocument();
    expect(
      within(column("Lights"))
        .getAllByRole("article")
        .map((a) => a.getAttribute("aria-label")),
    ).toEqual([
      "L1 Lighting – Kitchen/Dining",
      "L2 Lighting – Living/Bath",
      "L3 Lighting – Bedrooms",
      "L4 Lighting – Outdoor",
      "L5 Lighting – Other",
    ]);
    expect(within(column("Sockets")).getAllByRole("article")).toHaveLength(5);
  });

  it("lists each Circuit's devices by room, with the placeholder cable", () => {
    render(<CircuitsPage />);
    const bedrooms = card(/^L3 /);
    expect(roomRows(bedrooms)).toEqual(["Bedroom 1", "Bedroom 2", "Bedroom 3"]);
    expect(within(bedrooms).getByText("NYM-J 3x1.5 · 5 devices")).toBeInTheDocument();
    const living = within(byRoom(card(/^S2 /))).getByRole("listitem", { name: "Living" });
    expect(
      within(living)
        .getAllByRole("img")
        .map((i) => i.getAttribute("aria-label")),
    ).toEqual(["Socket"]);
  });

  it("puts the one-device Circuits as rows in one Appliances card, which ends with Not on a circuit", () => {
    render(<CircuitsPage />);
    const appliances = column("Appliances");
    expect(within(appliances).getByText("4 circuits")).toBeInTheDocument();
    const list = within(appliances).getByRole("list", { name: "One-device circuits" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
      "D1 Washing machine",
      "D2 Cooktop (3-phase)",
      "D3 Oven",
      "D4 Dishwasher",
    ]);
    expect(within(rows[0]!).getByText("Laundry · own circuit")).toBeInTheDocument();
    expect(within(rows[2]!).getByText("Kitchen · direct from the board")).toBeInTheDocument();
    const off = within(appliances).getByRole("region", { name: "Not on a circuit" });
    expect(within(off).getByText("Every device on the plan is on a circuit.")).toBeInTheDocument();
  });

  it("lists the devices on no Circuit, by room", () => {
    const plan = state().plan!;
    const socket = plan.devices.find((d) => d.type === "socket")!;
    show({
      ...plan,
      circuits: plan.circuits.map((c) => ({ ...c, deviceIds: c.deviceIds.filter((id) => id !== socket.id) })),
    });
    render(<CircuitsPage />);
    const off = screen.getByRole("region", { name: "Not on a circuit: 1" });
    const room = plan.spaces.find((s) => s.id === socket.spaceId)!.name;
    expect(roomRows(off)).toEqual([room]);
  });

  it("shows a Warning on its Circuit's card, with its fix", async () => {
    const plan = state().plan!;
    // A ceiling light that sits outside every room: "Device outside any room".
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor")!;
    const light = plan.devices.find((d) => d.mount === "ceiling")!;
    show({
      ...plan,
      devices: plan.devices.map((d) =>
        d === light ? { ...light, spaceId: outdoor.id, position: { x: -5000, y: -5000 } } : d,
      ),
    });
    render(<CircuitsPage />);
    const circuit = plan.circuits.find((c) => c.deviceIds.includes(light.id))!;
    const note = within(card(new RegExp(`^${circuit.label} `))).getByRole("note");
    expect(note).toHaveTextContent("Device outside any room");

    await userEvent.click(within(note).getByRole("button", { name: "Show on plan" }));
    expect(layoutStore.getState().tab).toBe("plan");
    expect(state().selection).toEqual([{ kind: "device", id: light.id }]);
  });

  it("shows the board Warnings above the columns, with their fix", async () => {
    const plan = state().plan!;
    show({ ...plan, devices: plan.devices.filter((d) => d.type !== "board") });
    render(<CircuitsPage />);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("No main board");
    await userEvent.click(within(note).getByRole("button", { name: "Place the main board" }));
    expect(state().tool).toBe("device");
  });
});
