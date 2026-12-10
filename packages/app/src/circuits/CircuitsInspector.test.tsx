import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { CircuitsPage } from "./CircuitsPage.tsx";

/*
 * The Circuits page's docked Inspector (PRD #256 story 39): a Circuit's load, Outlets, routed
 * length and wiring with its order's padlock; a box's and a device's panels with their edits
 * (Milestone 4, PRD #172 stories 20, 22 and 25), each one Plan edit.
 */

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
const inspector = () => screen.getByRole("complementary", { name: "Inspector" });
const panel = () => within(inspector());
const pick = (code: string) =>
  userEvent.click(screen.getByRole("button", { name: new RegExp(`^Show ${code} .* in the Inspector$`) }));
/** The picked Circuit's wiring in the Inspector. */
const wiring = () => panel().getByRole("region", { name: "Wiring" });
const rows = () =>
  within(wiring())
    .queryAllByRole("listitem")
    .map((r) => r.getAttribute("aria-label"));
const spaceId = (name: string) => plan().spaces.find((s) => s.name === name)!.id;
const lockedOrder = (label: string) => plan().circuits.find((c) => c.label === label)!.lockedOrder;

/** A box of the picked Circuit's wiring, opened in the Inspector. */
async function openBox(code: string, name: string | RegExp) {
  await pick(code);
  await userEvent.click(within(wiring()).getByRole("listitem", { name }));
}

describe("the Inspector for a Circuit", () => {
  it("starts empty, then shows the picked Circuit's load, Outlets and routed length", async () => {
    render(<CircuitsPage />);
    expect(panel().getByText("Nothing picked")).toBeInTheDocument();
    await pick("S3");
    expect(panel().getByRole("heading", { level: 2, name: "Sockets – Bedrooms" })).toBeInTheDocument();
    const load = panel().getByRole("region", { name: "Load" });
    // 3 × 200 W × 0.5 at 230 V; the limit is B16 × 230 V × 0.8.
    expect(load).toHaveTextContent("Assessed load300 W · 1.3 Alimit 2.9 kW");
    expect(load).toHaveTextContent("Outlets3 / 6");
    expect(load).toHaveTextContent("Routed lengthnot routed");
    // A lights Circuit has no Outlets.
    await pick("L3");
    expect(panel().getByRole("region", { name: "Load" })).not.toHaveTextContent("Outlets");
  });

  it("shows the routed length to the farthest device", async () => {
    const oven = plan().circuits.find((c) => c.label === "D3")!;
    const cable = plan().cables.find((c) => c.circuitId === oven.id)!;
    state().commitPlan({
      ...plan(),
      routes: [{ id: "route-oven", cableId: cable.id, legIds: ["leg:oven:1"] }],
      routeLegs: [
        {
          id: "leg:oven:1",
          routeId: "route-oven",
          kind: "attic",
          path: [
            { x: 0, y: 0, z: 2950 },
            { x: 4230, y: 0, z: 2950 },
          ],
        },
      ],
    } as Plan);
    render(<CircuitsPage />);
    await pick("D3");
    expect(panel().getByRole("region", { name: "Load" })).toHaveTextContent(
      "Routed length4.2 mto the farthest device",
    );
  });

  it("shows the voltage drop with its formula once the Circuit is routed", async () => {
    const oven = plan().circuits.find((c) => c.label === "D3")!;
    const cable = plan().cables.find((c) => c.circuitId === oven.id)!;
    render(<CircuitsPage />);
    await pick("D3");
    expect(panel().getByRole("region", { name: "Load" })).toHaveTextContent("Voltage dropnot routed");
    expect(panel().queryByLabelText("Voltage drop formula")).toBeNull();
    act(() =>
      state().commitPlan({
        ...plan(),
        routes: [{ id: "route-oven", cableId: cable.id, legIds: ["leg:oven:1"] }],
        routeLegs: [
          {
            id: "leg:oven:1",
            routeId: "route-oven",
            kind: "attic",
            path: [
              { x: 0, y: 0, z: 2950 },
              { x: 4230, y: 0, z: 2950 },
            ],
          },
        ],
      } as Plan),
    );
    // 4.23 m + 1.2 m of slack, 5.63 mΩ/m (4 mm²), 3500 W / 230 V = 15.2 A: 0.93 V of 230 V = 0.4 %, + 1 % upstream.
    expect(panel().getByRole("region", { name: "Load" })).toHaveTextContent("Voltage drop1.4 %limit 5 %");
    expect(panel().getByLabelText("Voltage drop formula")).toHaveTextContent(
      "ΔU = 2 · 5.63 mΩ/m · 5.4 m · 15.2 A = 0.93 V ÷ 230 V = 0.4 % + 1 % upstream = 1.4 %",
    );
  });

  it("opens the Circuit edit dialog on its devices or its Switch links", async () => {
    render(<CircuitsPage />);
    await pick("L3");
    await userEvent.click(panel().getByRole("button", { name: "Edit devices and name" }));
    let dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("tab", { name: "Devices" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await userEvent.click(panel().getByRole("button", { name: "Switch links" }));
    dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("tab", { name: "Switch links" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("offers Switch links only on a lights Circuit", async () => {
    render(<CircuitsPage />);
    await pick("S3");
    expect(panel().getByRole("button", { name: "Edit devices and name" })).toBeInTheDocument();
    expect(panel().queryByRole("button", { name: "Switch links" })).toBeNull();
  });

  it("locks the wiring order as it is with the open padlock, and unlocks it with the closed one", async () => {
    render(<CircuitsPage />);
    await pick("L3");
    expect(within(wiring()).getByText("Order proposed")).toBeInTheDocument();
    const before = rows();
    const lock = panel().getByRole("button", { name: "Lock the wiring order" });
    await userEvent.hover(lock);
    expect(await screen.findByText(/^Unlocked: the proposal may change the order/)).toBeInTheDocument();
    await userEvent.click(lock);
    expect(lockedOrder("L3")?.boxIds).toHaveLength(3);
    expect(rows()).toEqual(before);
    expect(within(wiring()).getByText("Order locked")).toBeInTheDocument();
    const unlock = panel().getByRole("button", { name: "Unlock the wiring order" });
    expect(unlock).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(unlock);
    expect(lockedOrder("L3")).toBeUndefined();
  });
});

describe("the Inspector for a box", () => {
  it("shows what is in the box, its Switch links and a map, under a line back to its Circuit", async () => {
    render(<CircuitsPage />);
    await openBox("L3", "1, Bedroom 1 box");
    expect(panel().getByRole("heading", { level: 2, name: "Bedroom 1 box" })).toBeInTheDocument();
    expect(panel().getByText("L3 Lighting – Bedrooms · box 1 of 3")).toBeInTheDocument();
    expect(panel().getByRole("region", { name: "In this box" })).toHaveTextContent(/Light.*Switch/);
    expect(panel().getByText(/Fed from the main board\./)).toBeInTheDocument();
    expect(panel().getByRole("region", { name: "Switch links" })).toHaveTextContent("Switch");
    expect(panel().getByRole("img", { name: "Locator map" })).toBeInTheDocument();
    expect(panel().getByRole("button", { name: "Move up" })).toBeDisabled();
    expect(panel().getByRole("button", { name: "Move down" })).toBeEnabled();
    // The sample's own boxes were proposed, not placed.
    expect(panel().queryByRole("button", { name: "Remove box" })).toBeNull();
    await userEvent.click(panel().getByRole("button", { name: "L3 Lighting – Bedrooms" }));
    expect(panel().getByRole("heading", { level: 2, name: "Lighting – Bedrooms" })).toBeInTheDocument();
  });

  it("Move down reorders the Circuit's boxes, locks the order and undoes in one step", async () => {
    render(<CircuitsPage />);
    await openBox("L3", "1, Bedroom 1 box");
    await userEvent.click(panel().getByRole("button", { name: "Move down" }));
    expect(lockedOrder("L3")?.boxIds).toHaveLength(3);
    expect(panel().getByText("L3 Lighting – Bedrooms · box 2 of 3")).toBeInTheDocument();
    // The order's padlock in the box's head is closed now.
    expect(panel().getByRole("button", { name: "Unlock the wiring order" })).toBeInTheDocument();
    await userEvent.click(panel().getByRole("button", { name: "L3 Lighting – Bedrooms" }));
    expect(rows()).toEqual(["1, Bedroom 3 box", "2, Bedroom 1 box", "3, Bedroom 2 box"]);
    act(() => state().undo());
    expect(rows()).toEqual(["1, Bedroom 1 box", "2, Bedroom 3 box", "3, Bedroom 2 box"]);
    expect(lockedOrder("L3")).toBeUndefined();
  });

  it("goes back to the suggested order from the padlock in the box's head", async () => {
    render(<CircuitsPage />);
    await openBox("L3", "1, Bedroom 1 box");
    await userEvent.click(panel().getByRole("button", { name: "Move down" }));
    await userEvent.click(panel().getByRole("button", { name: "Unlock the wiring order" }));
    expect(lockedOrder("L3")).toBeUndefined();
    expect(panel().getByText("L3 Lighting – Bedrooms · box 1 of 3")).toBeInTheDocument();
  });

  it("shows Remove box only for a placed box, and Remove returns its devices", async () => {
    act(() => {
      expect(
        state().applyEdit({
          type: "addBox",
          spaceId: spaceId("Living"),
          position: { x: 3000, y: 3000, z: 2400 },
        }),
      ).toBeNull();
    });
    const placed = plan().boxes.filter((b) => /^box-\d+$/.test(b.id));
    expect(placed.length).toBeGreaterThan(0);
    render(<CircuitsPage />);
    await openBox("L2", /^\d, Living box$/);
    expect(panel().getByRole("heading", { level: 2, name: "Living box (placed)" })).toBeInTheDocument();
    expect(panel().getByText(/Placed by you\./)).toBeInTheDocument();
    await userEvent.click(panel().getByRole("button", { name: "Remove box" }));
    // One box per cross-section was placed (lights and sockets); Remove takes the one selected.
    expect(plan().boxes.filter((b) => /^box-\d+$/.test(b.id))).toHaveLength(placed.length - 1);
    expect(panel().getByText("Nothing picked")).toBeInTheDocument();
    await pick("L2");
    expect(rows().some((r) => r?.endsWith("Living box"))).toBe(true);
    act(() => state().undo());
    expect(plan().boxes.filter((b) => /^box-\d+$/.test(b.id))).toHaveLength(placed.length);
  });

  it("drags a box row onto another to reorder the Circuit, one undo step", async () => {
    render(<CircuitsPage />);
    await pick("L3");
    const from = within(wiring()).getByRole("listitem", { name: "3, Bedroom 2 box" });
    const onto = within(wiring()).getByRole("listitem", { name: "1, Bedroom 1 box" });
    fireEvent.dragStart(from, { dataTransfer: { setData() {}, effectAllowed: "" } });
    fireEvent.dragOver(onto);
    fireEvent.drop(onto);
    expect(rows()).toEqual(["1, Bedroom 2 box", "2, Bedroom 1 box", "3, Bedroom 3 box"]);
    act(() => state().undo());
    expect(rows()).toEqual(["1, Bedroom 1 box", "2, Bedroom 3 box", "3, Bedroom 2 box"]);
  });
});

describe("the Inspector for a device in a chain", () => {
  /** A second socket in Bedroom 1, so S3's Bedroom 1 box has a chain of two. */
  const secondSocket = () => {
    const socket = plan().devices.find((d) => d.spaceId === spaceId("Bedroom 1") && d.type === "socket")!;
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
  };
  const bedroom1 = () => within(wiring()).getByRole("listitem", { name: "1, Bedroom 1 box" });

  it("splits a Socket chain at a device and moves devices along the chain", async () => {
    secondSocket();
    render(<CircuitsPage />);
    await pick("S3");
    expect(within(bedroom1()).getAllByRole("img", { name: "then" })).toHaveLength(1);
    const [, second] = within(bedroom1()).getAllByRole("button", { name: /^Socket \d/ });
    await userEvent.click(second!);
    expect(panel().getByText("Device 2 of 2 in its chain.")).toBeInTheDocument();
    expect(panel().getByRole("button", { name: "Move later" })).toBeDisabled();
    // Move it earlier, then it is first and cannot start a chain.
    await userEvent.click(panel().getByRole("button", { name: "Move earlier" }));
    expect(panel().getByText("Device 1 of 2 in its chain.")).toBeInTheDocument();
    expect(panel().queryByRole("button", { name: "Start a new chain here" })).toBeNull();
    await userEvent.click(panel().getByRole("button", { name: "Move later" }));
    await userEvent.click(panel().getByRole("button", { name: "Start a new chain here" }));
    await userEvent.click(panel().getByRole("button", { name: "S3 Sockets – Bedrooms" }));
    expect(within(bedroom1()).queryAllByRole("img", { name: "then" })).toEqual([]);
    expect(within(bedroom1()).getByText("2 chains from this box")).toBeInTheDocument();
    const s3 = plan().circuits.find((c) => c.label === "S3")!;
    expect(s3.lockedOrder?.chains.filter((c) => c.deviceIds.length === 1).length).toBeGreaterThanOrEqual(2);
  });

  it("drags a device before another in its box", async () => {
    secondSocket();
    render(<CircuitsPage />);
    await pick("S3");
    const order = () =>
      within(bedroom1())
        .getAllByRole("button", { name: /^Socket \d/ })
        .map((b) => b.textContent);
    const [a, b] = within(bedroom1()).getAllByRole("button", { name: /^Socket \d/ });
    const before = order();
    fireEvent.dragStart(b!, { dataTransfer: { setData() {}, effectAllowed: "" } });
    fireEvent.dragOver(a!);
    fireEvent.drop(a!);
    expect(order()).toEqual([...before].reverse());
    expect(lockedOrder("S3")).toBeDefined();
  });
});
