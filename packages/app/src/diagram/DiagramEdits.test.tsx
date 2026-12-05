import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { DiagramPage } from "./DiagramPage.tsx";

/* The Circuit diagram's docked inspector and its edits (PRD #172 stories 20, 22 and 25). */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
});

const plan = () => state().plan!;
const circuit = (name: RegExp) => screen.getByRole("group", { name });
const rows = (group: HTMLElement) =>
  within(group)
    .queryAllByRole("listitem")
    .map((r) => r.getAttribute("aria-label"));
const inspector = () => screen.getByRole("complementary", { name: "Inspector" });
const spaceId = (name: string) => plan().spaces.find((s) => s.name === name)!.id;

describe("the docked inspector", () => {
  it("starts empty, and shows a box with what is in it, its Switch links and a map", async () => {
    render(<DiagramPage />);
    expect(within(inspector()).getByText("Nothing selected")).toBeInTheDocument();
    await userEvent.click(within(circuit(/^L3 /)).getByRole("listitem", { name: "1, Bedroom 1 box" }));
    const panel = within(inspector());
    expect(panel.getByRole("heading", { level: 2, name: "Bedroom 1 box" })).toBeInTheDocument();
    expect(panel.getByText("L3 Lighting – Bedrooms · box 1 of 3")).toBeInTheDocument();
    expect(panel.getByRole("region", { name: "In this box" })).toHaveTextContent(/Light.*Switch/);
    expect(panel.getByText(/Fed from the main board\./)).toBeInTheDocument();
    expect(panel.getByRole("region", { name: "Switch links" })).toHaveTextContent("Switch");
    expect(panel.getByRole("img", { name: "Locator map" })).toBeInTheDocument();
    expect(panel.getByRole("button", { name: "Move up" })).toBeDisabled();
    expect(panel.getByRole("button", { name: "Move down" })).toBeEnabled();
    // The sample's own boxes were proposed, not placed.
    expect(panel.queryByRole("button", { name: "Remove box" })).toBeNull();
  });

  it("Move down reorders the Circuit's boxes, pins the order and undoes in one step", async () => {
    render(<DiagramPage />);
    const bedrooms = circuit(/^L3 /);
    await userEvent.click(within(bedrooms).getByRole("listitem", { name: "1, Bedroom 1 box" }));
    await userEvent.click(within(inspector()).getByRole("button", { name: "Move down" }));
    expect(rows(bedrooms)).toEqual(["1, Bedroom 3 box", "2, Bedroom 1 box", "3, Bedroom 2 box"]);
    const l3 = plan().circuits.find((c) => c.label === "L3")!;
    expect(l3.pinnedOrder?.boxIds).toHaveLength(3);
    expect(within(inspector()).getByText("L3 Lighting – Bedrooms · box 2 of 3")).toBeInTheDocument();
    await userEvent.click(within(inspector()).getByRole("button", { name: "Move up" }));
    expect(rows(bedrooms)).toEqual(["1, Bedroom 1 box", "2, Bedroom 3 box", "3, Bedroom 2 box"]);
    act(() => state().undo());
    expect(rows(bedrooms)).toEqual(["1, Bedroom 3 box", "2, Bedroom 1 box", "3, Bedroom 2 box"]);
  });

  it("goes back to the suggested order from the pin tag", async () => {
    render(<DiagramPage />);
    await userEvent.click(within(circuit(/^L3 /)).getByRole("listitem", { name: "1, Bedroom 1 box" }));
    await userEvent.click(within(inspector()).getByRole("button", { name: "Move down" }));
    await userEvent.click(within(inspector()).getByRole("button", { name: "Back to the suggested order" }));
    expect(rows(circuit(/^L3 /))).toEqual(["1, Bedroom 1 box", "2, Bedroom 3 box", "3, Bedroom 2 box"]);
    expect(plan().circuits.find((c) => c.label === "L3")!.pinnedOrder).toBeUndefined();
  });

  it("shows Remove box only for a placed box, and Remove returns its devices", async () => {
    const living = spaceId("Living");
    act(() => {
      expect(
        state().applyEdit({ type: "addBox", spaceId: living, position: { x: 3000, y: 3000, z: 2400 } }),
      ).toBeNull();
    });
    const placed = plan().boxes.filter((b) => /^box-\d+$/.test(b.id));
    expect(placed.length).toBeGreaterThan(0);
    render(<DiagramPage />);
    const lighting = circuit(/^L2 /);
    const livingRow = within(lighting).getByRole("listitem", { name: /^\d, Living box$/ });
    await userEvent.click(livingRow);
    const panel = within(inspector());
    expect(panel.getByRole("heading", { level: 2, name: "Living box (placed)" })).toBeInTheDocument();
    expect(panel.getByText(/Placed by you\./)).toBeInTheDocument();
    await userEvent.click(panel.getByRole("button", { name: "Remove box" }));
    // One box per cross-section was placed (lights and sockets); Remove takes the one selected.
    expect(plan().boxes.filter((b) => /^box-\d+$/.test(b.id))).toHaveLength(placed.length - 1);
    expect(within(inspector()).getByText("Nothing selected")).toBeInTheDocument();
    expect(rows(circuit(/^L2 /)).some((r) => r?.endsWith("Living box"))).toBe(true);
    act(() => state().undo());
    expect(plan().boxes.filter((b) => /^box-\d+$/.test(b.id))).toHaveLength(placed.length);
  });

  it("splits a Socket chain at a device and moves devices along the chain", async () => {
    const bedroom = spaceId("Bedroom 1");
    const socket = plan().devices.find((d) => d.spaceId === bedroom && d.type === "socket")!;
    if (socket.mount === "ceiling") throw new Error("a wall socket");
    act(() => {
      expect(
        state().applyEdit({
          type: "addDevice",
          deviceType: "socket",
          mount: "wall",
          wallFaceId: socket.wallFaceId,
          offsetMm: socket.offsetMm > 1000 ? socket.offsetMm - 600 : socket.offsetMm + 600,
        }),
      ).toBeNull();
    });
    render(<DiagramPage />);
    const box = within(circuit(/^S3 /)).getByRole("listitem", { name: "1, Bedroom 1 box" });
    expect(within(box).getAllByRole("img", { name: "then" })).toHaveLength(1);
    const [, second] = within(box).getAllByRole("button", { name: /^Socket \d/ });
    await userEvent.click(second!);
    const panel = within(inspector());
    expect(panel.getByText("Device 2 of 2 in its chain.")).toBeInTheDocument();
    expect(panel.getByRole("button", { name: "Move later" })).toBeDisabled();
    // Move it earlier, then it is first and cannot start a chain.
    await userEvent.click(panel.getByRole("button", { name: "Move earlier" }));
    expect(panel.getByText("Device 1 of 2 in its chain.")).toBeInTheDocument();
    expect(panel.queryByRole("button", { name: "Start a new chain here" })).toBeNull();
    await userEvent.click(panel.getByRole("button", { name: "Move later" }));
    await userEvent.click(panel.getByRole("button", { name: "Start a new chain here" }));
    expect(within(box).queryAllByRole("img", { name: "then" })).toEqual([]);
    expect(within(box).getByText("2 chains from this box")).toBeInTheDocument();
    const l = plan().circuits.find((c) => c.label === "S3")!;
    expect(l.pinnedOrder?.chains.filter((c) => c.deviceIds.length === 1).length).toBeGreaterThanOrEqual(2);
  });

  it("drags a box row onto another to reorder the Circuit, one undo step", () => {
    render(<DiagramPage />);
    const bedrooms = circuit(/^L3 /);
    const from = within(bedrooms).getByRole("listitem", { name: "3, Bedroom 2 box" });
    const onto = within(bedrooms).getByRole("listitem", { name: "1, Bedroom 1 box" });
    fireEvent.dragStart(from, { dataTransfer: { setData() {}, effectAllowed: "" } });
    fireEvent.dragOver(onto);
    fireEvent.drop(onto);
    expect(rows(bedrooms)).toEqual(["1, Bedroom 2 box", "2, Bedroom 1 box", "3, Bedroom 3 box"]);
    act(() => state().undo());
    expect(rows(bedrooms)).toEqual(["1, Bedroom 1 box", "2, Bedroom 3 box", "3, Bedroom 2 box"]);
  });

  it("drags a device before another in its box", () => {
    const bedroom = spaceId("Bedroom 1");
    const socket = plan().devices.find((d) => d.spaceId === bedroom && d.type === "socket")!;
    if (socket.mount === "ceiling") throw new Error("a wall socket");
    act(() => {
      state().applyEdit({
        type: "addDevice",
        deviceType: "socket",
        mount: "wall",
        wallFaceId: socket.wallFaceId,
        offsetMm: socket.offsetMm > 1000 ? socket.offsetMm - 600 : socket.offsetMm + 600,
      });
    });
    render(<DiagramPage />);
    const box = within(circuit(/^S3 /)).getByRole("listitem", { name: "1, Bedroom 1 box" });
    const order = () =>
      within(box)
        .getAllByRole("button", { name: /^Socket \d/ })
        .map((b) => b.textContent);
    const [a, b] = within(box).getAllByRole("button", { name: /^Socket \d/ });
    const before = order();
    fireEvent.dragStart(b!, { dataTransfer: { setData() {}, effectAllowed: "" } });
    fireEvent.dragOver(a!);
    fireEvent.drop(a!);
    expect(order()).toEqual([...before].reverse());
    expect(plan().circuits.find((c) => c.label === "S3")!.pinnedOrder).toBeDefined();
  });
});
