import { boardOrder, createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { withoutRuleWarnings } from "../test/ruleChecks.ts";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { AddSwitchToast } from "./AddSwitch.tsx";
import { CircuitsPage } from "./CircuitsPage.tsx";
import { groupingStore } from "./groups.ts";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  // These tests read the cards by Kind; Board grouping has its own tests (Protection.test.tsx).
  groupingStore.getState().setGrouping("kind");
  state().closeProject();
  state().openProject(sample);
  // The cards' own notes: without the IP and main fuse Warnings the sample raises as drawn.
  state().commitPlan(withoutRuleWarnings(state().plan!));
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

describe("Circuits page", () => {
  it("groups the sample house's Circuits by Kind: Lights, Sockets, Appliances, then Not on a circuit", () => {
    render(<CircuitsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Circuits" })).toBeInTheDocument();
    expect(screen.getByText("14 circuits, suggested from your devices.")).toBeInTheDocument();
    const groups = screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
    expect(groups).toEqual([
      "Board",
      "Main Meter board",
      "Lights",
      "Sockets",
      "Appliances",
      "Not on a circuit",
    ]);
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

  it("shows each card's assessed load, its Outlets x / 6 on a sockets Circuit, and its routed length", () => {
    const plan = state().plan!;
    // The Oven's own cable from the board, routed 4.2 m.
    const oven = plan.circuits.find((c) => c.label === "D3")!;
    const cable = plan.cables.find((c) => c.circuitId === oven.id)!;
    show({
      ...plan,
      routes: [{ id: "route-oven", cableId: cable.id, legIds: ["leg:oven:1"] }],
      routeLegs: [
        {
          id: "leg:oven:1",
          routeId: "route-oven",
          kind: "attic",
          path: [
            { x: 0, y: 0, z: 2950 },
            { x: 4200, y: 0, z: 2950 },
          ],
        },
      ],
    } as Plan);
    render(<CircuitsPage />);
    const numbers = (code: string) =>
      within(card(new RegExp(`^${code} `))).getByLabelText("Load, outlets, routed length and voltage drop");
    // Three single sockets, 200 W each at the sockets' Diversity factor 0.5.
    expect(numbers("S3")).toHaveTextContent("300 W · 3 / 6 Outlets · not routed");
    // Lights count by load only: no Outlets.
    expect(numbers("L3")).toHaveTextContent("180 W · not routed");
    // Routed 4.2 m + 1.2 m of slack at 15.2 A on 4 mm²: 0.4 % + 1 % upstream. Not routed: no drop.
    expect(numbers("D3")).toHaveTextContent("3.5 kW · 4 m · ΔU 1.4 %");
    expect(numbers("S3")).not.toHaveTextContent("ΔU");
    expect(within(numbers("S3")).queryByText(/./, { selector: "[data-over]" })).toBeNull();
  });

  it("turns the voltage drop amber over the Circuit's own limit, 3 % for lights and 5 % for the rest", () => {
    const plan = state().plan!;
    const oven = plan.circuits.find((c) => c.label === "D3")!;
    const cable = plan.cables.find((c) => c.circuitId === oven.id)!;
    const routed = {
      ...plan,
      routes: [{ id: "route-oven", cableId: cable.id, legIds: ["leg:oven:1"] }],
      routeLegs: [
        {
          id: "leg:oven:1",
          routeId: "route-oven",
          kind: "attic",
          path: [
            { x: 0, y: 0, z: 2950 },
            { x: 4200, y: 0, z: 2950 },
          ],
        },
      ],
    } as Plan;
    const overrides = (o: Record<string, number>) => ({
      ...routed,
      ruleSet: { ...routed.ruleSet, overrides: o },
    });
    show(overrides({ "voltage-drop.maxDropPercentLighting": 0.5 }));
    render(<CircuitsPage />);
    const drop = () => within(card(/^D3 /)).getByText("ΔU 1.4 %");
    // The lighting limit does not apply to the oven's Circuit.
    expect(drop()).not.toHaveAttribute("data-over");
    act(() => show(overrides({ "voltage-drop.maxDropPercentOther": 1.2 })));
    expect(drop()).toHaveAttribute("data-over", "true");
  });

  it("turns a number amber when the Circuit is over its limit", () => {
    const plan = state().plan!;
    // Seven more Outlets on S3, kept as they are (a plan file would hold them).
    const s3 = plan.circuits.find((c) => c.label === "S3")!;
    const socket = plan.devices.find((d) => d.id === s3.deviceIds[0])!;
    show({
      ...plan,
      devices: plan.devices.map((d) => (d === socket ? { ...socket, gangs: 4 } : d)),
    });
    render(<CircuitsPage />);
    const numbers = within(card(/^S3 /)).getByLabelText("Load, outlets, routed length and voltage drop");
    expect(numbers).toHaveTextContent("6 / 6 Outlets");
    act(() =>
      show({
        ...state().plan!,
        devices: state().plan!.devices.map((d) => (d.id === socket.id ? { ...socket, gangs: 5 } : d)),
      }),
    );
    expect(within(numbers).getByText("7 / 6 Outlets")).toHaveAttribute("data-over", "true");
  });

  it("lists each Circuit's devices by room in cable order, with the Feeder cable and its boxes", () => {
    render(<CircuitsPage />);
    const bedrooms = card(/^L3 /);
    expect(roomRows(bedrooms)).toEqual(["Bedroom 1", "Bedroom 3", "Bedroom 2"]);
    expect(
      within(bedrooms).getByText("MBCu (NYM-J) 3×1.5 · 3 junction boxes · 5 devices"),
    ).toBeInTheDocument();
    const living = within(byRoom(card(/^S2 /))).getByRole("listitem", { name: "Living" });
    expect(
      within(living)
        .getAllByRole("img")
        .map((i) => i.getAttribute("aria-label")),
    ).toEqual(["Socket"]);
  });

  it("shows the one-device Circuits as cards under Appliances, symbols not draggable", () => {
    render(<CircuitsPage />);
    const appliances = column("Appliances");
    expect(within(appliances).getByText("4 circuits")).toBeInTheDocument();
    const cards = within(appliances).getAllByRole("article");
    expect(cards.map((r) => r.getAttribute("aria-label"))).toEqual([
      "D1 Washing machine",
      "D2 Cooktop (3-phase)",
      "D3 Oven",
      "D4 Dishwasher",
    ]);
    expect(roomRows(cards[0]!)).toEqual(["Laundry"]);
    expect(within(cards[0]!).getByRole("img", { name: "Washing machine" })).toHaveAttribute(
      "draggable",
      "false",
    );
    const off = screen.getByRole("region", { name: "Not on a circuit" });
    expect(within(off).getByText("Every device on the plan is on a circuit.")).toBeInTheDocument();
  });

  it("picks a Circuit from its card's header for the docked Inspector", async () => {
    render(<CircuitsPage />);
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    expect(within(inspector).getByText("Nothing picked")).toBeInTheDocument();
    const pick = screen.getByRole("button", { name: "Show L3 Lighting – Bedrooms in the Inspector" });
    await userEvent.click(pick);
    expect(pick).toHaveAttribute("aria-pressed", "true");
    expect(card(/^L3 /)).toHaveAttribute("aria-current", "true");
    expect(
      within(inspector).getByRole("heading", { level: 2, name: "Lighting – Bedrooms" }),
    ).toBeInTheDocument();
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
    // A ceiling light that sits outside every room: "Device outside any room" (IP44, so it is
    // the only Warning there).
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor")!;
    const light = plan.devices.find((d) => d.mount === "ceiling")!;
    show({
      ...plan,
      devices: plan.devices.map((d) =>
        d === light ? { ...light, spaceId: outdoor.id, ipRating: 44, position: { x: -5000, y: -5000 } } : d,
      ),
    });
    render(<CircuitsPage />);
    const circuit = plan.circuits.find((c) => c.deviceIds.includes(light.id))!;
    const note = within(card(new RegExp(`^${circuit.label} `)))
      .getAllByRole("note")
      .find((n) => n.textContent?.includes("Device outside any room"))!;
    expect(note).toHaveTextContent("Device outside any room");

    await userEvent.click(within(note).getByRole("button", { name: "Show on plan" }));
    expect(layoutStore.getState().tab).toBe("plan");
    expect(state().selection).toEqual([{ kind: "device", id: light.id }]);
  });

  it("shows the board Warnings above the groups, with their fix", async () => {
    const plan = state().plan!;
    show({ ...plan, devices: plan.devices.filter((d) => d.type !== "board") });
    render(<CircuitsPage />);
    // Above the groups, so the first note on the page.
    const note = screen.getAllByRole("note")[0]!;
    expect(note).toHaveTextContent("No main board");
    await userEvent.click(within(note).getByRole("button", { name: "Place the main board" }));
    expect(state().tool).toBe("device");
  });
});

describe("Hand-made Circuits (#177)", () => {
  /** Drag the first symbol in a room's row on one card onto another card. */
  const drag = (from: HTMLElement, room: string, onto: HTMLElement) => {
    const row = within(byRoom(from)).getByRole("listitem", { name: room });
    const symbol = within(row).getAllByRole("img")[0]!;
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (k: string, v: string) => data.set(k, v),
      getData: (k: string) => data.get(k) ?? "",
      get types() {
        return [...data.keys()];
      },
      effectAllowed: "",
    };
    fireEvent.dragStart(symbol, { dataTransfer });
    fireEvent.dragOver(onto, { dataTransfer });
    fireEvent.drop(onto, { dataTransfer });
    fireEvent.dragEnd(symbol, { dataTransfer });
  };
  const pins = () => state().plan!.circuits.flatMap((c) => c.lockedDeviceIds);

  it("moves a device when its symbol is dropped on another card, Locks it with a closed padlock, and undoes in one step", () => {
    const before = state().plan!;
    render(<CircuitsPage />);
    expect(screen.queryByText(/locked/)).not.toBeInTheDocument();
    drag(card(/^S2 /), "Living", card(/^S1 /));
    expect(pins()).toHaveLength(1);
    expect(roomRows(card(/^S1 /))).toContain("Living");
    expect(roomRows(card(/^S2 /))).not.toContain("Living");
    expect(screen.getByText("1 locked")).toBeInTheDocument();
    // The moved socket wears the closed padlock on its new card; nothing else does.
    const living = within(byRoom(card(/^S1 /))).getByRole("listitem", { name: "Living" });
    expect(living.querySelectorAll("[data-locked=true]")).toHaveLength(1);
    expect(document.querySelectorAll("[data-locked=true]")).toHaveLength(1);
    act(() => state().undo());
    expect(state().plan!.circuits).toEqual(before.circuits);
    expect(pins()).toEqual([]);
  });

  it("refuses a drop on a card of another kind", () => {
    render(<CircuitsPage />);
    drag(card(/^S2 /), "Living", card(/^L1 /));
    expect(pins()).toEqual([]);
  });

  it("goes Back to suggestions, clearing the locks, in one undo step", async () => {
    render(<CircuitsPage />);
    expect(screen.queryByRole("button", { name: /Back to suggestions/ })).not.toBeInTheDocument();
    const before = state().plan!;
    // A Circuit emptied by the move is dropped, and comes back with a new id.
    const shape = (plan: Plan) => boardOrder(plan).map((c) => [c.label, c.deviceIds]);
    drag(card(/^S2 /), "Living", card(/^S1 /));
    const moved = state().plan!;
    await userEvent.click(screen.getByRole("button", { name: /Back to suggestions/ }));
    expect(pins()).toEqual([]);
    expect(shape(state().plan!)).toEqual(shape(before));
    state().undo();
    expect(state().plan!.circuits).toEqual(moved.circuits);
  });

  it("edits a Circuit in a dialog: ticking a device on another Circuit tags it and the footer says what Save changes", async () => {
    const before = state().plan!;
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Edit S2 / }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Nothing changes yet");
    const tick = within(dialog)
      .getAllByRole("checkbox")
      .find((c) => c.getAttribute("aria-checked") === "false")!;
    await userEvent.click(tick);
    expect(tick).toBeChecked();
    expect(within(dialog).getByText(/^moves from S\d$/)).toBeInTheDocument();
    expect(within(dialog).getByRole("status")).toHaveTextContent(
      /^Save moves Socket in .+ from S\d to this circuit\.$/,
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(pins()).toHaveLength(1);
    state().undo();
    expect(state().plan!.circuits).toEqual(before.circuits);
  });

  it("draws the Circuit's boxes and its straight box-to-box lines on the dialog's map", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Edit L3 / }));
    const map = within(screen.getByRole("dialog")).getByRole("group", { name: /^Plan of / });
    expect(
      within(map)
        .getAllByRole("img")
        .map((i) => i.getAttribute("aria-label")),
    ).toEqual([
      "Feeder from the board to the Bedroom 1 junction box",
      "Hub link to the Bedroom 3 junction box",
      "Hub link to the Bedroom 2 junction box",
      "Bedroom 1 junction box",
      "Bedroom 3 junction box",
      "Bedroom 2 junction box",
    ]);
  });

  it("names the Circuit from the dialog's header", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Edit S2 / }));
    const dialog = screen.getByRole("dialog");
    const name = within(dialog).getByRole("textbox", { name: "Circuit name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Kitchen and wet rooms");
    expect(within(dialog).getByRole("status")).toHaveTextContent("Save renames it “Kitchen and wet rooms”.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(card(/^S2 Kitchen and wet rooms/)).toBeInTheDocument();
  });

  it("creates a Circuit from a dialog, with the devices ticked", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: "New circuit" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Circuit name" }), "Office");
    await userEvent.click(within(dialog).getAllByRole("checkbox")[0]!);
    expect(within(dialog).getByRole("status")).toHaveTextContent(/^Save creates S\d+ with Socket in .+\.$/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Create circuit" }));
    expect(state().plan!.circuits.some((c) => c.name === "Office")).toBe(true);
    expect(card(/Office/)).toBeInTheDocument();
    expect(screen.getByText("1 locked")).toBeInTheDocument();
  });

  it("shows the Circuit's devices on a map and toggles one from it", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Edit S2 / }));
    const dialog = screen.getByRole("dialog");
    const map = within(dialog).getByRole("group", { name: /^Plan of .* with the socket/ });
    const dots = within(map).getAllByRole("checkbox");
    const off = dots.find((d) => d.getAttribute("aria-checked") === "false")!;
    await userEvent.click(off);
    expect(off).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getByRole("status")).toHaveTextContent(/^Save moves /);
  });

  it("searches by circuit, room or device, and offers New lights circuit while not searching", async () => {
    render(<CircuitsPage />);
    expect(screen.getByRole("button", { name: /New lights circuit/ })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search" }), "laundry");
    expect(screen.queryByRole("button", { name: /New lights circuit/ })).not.toBeInTheDocument();
    expect(
      within(column("Appliances"))
        .getAllByRole("article")
        .map((a) => a.getAttribute("aria-label")),
    ).toEqual(["D1 Washing machine"]);
    await userEvent.clear(screen.getByRole("searchbox", { name: "Search" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search" }), "zzzz");
    expect(screen.getByText("No circuit matches “zzzz”")).toBeInTheDocument();
  });

  it("opens New lights circuit with Lights chosen", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: /New lights circuit/ }));
    const feeds = within(screen.getByRole("dialog")).getByRole("group", { name: "Feeds" });
    expect(within(feeds).getByRole("button", { name: "Lights" })).toHaveAttribute("aria-pressed", "true");
  });

  it("renames a dedicated Circuit from its card", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Edit D1 / }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("One appliance")).toBeInTheDocument();
    const name = within(dialog).getByRole("textbox", { name: "Circuit name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Washer");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(screen.getByRole("article", { name: "D1 Washer" })).toBeInTheDocument();
  });
});

describe("Switch links and Add switch (#178)", () => {
  const plan = () => state().plan!;
  const spaceIdOf = (name: string) => plan().spaces.find((s) => s.name === name)!.id;
  const switchesIn = (room: string) =>
    plan().devices.filter((d) => d.spaceId === spaceIdOf(room) && d.type === "switch");
  const renderWithToast = () =>
    render(
      <>
        <CircuitsPage />
        <AddSwitchToast />
      </>,
    );

  it("counts a card's unswitched lights in one note, with Link switches and Add switch", async () => {
    renderWithToast();
    const other = card(/^L5 /);
    const note = within(other).getByRole("note");
    expect(note).toHaveTextContent("1 light has no switch");
    expect(within(note).getByRole("button", { name: "Link switches" })).toBeInTheDocument();
    await userEvent.click(within(note).getByRole("button", { name: "Add switch" }));
    expect(switchesIn("Garage")).toHaveLength(1);
    // The note goes (the new switch, IP20 in the Garage, raises its own IP Warning).
    expect(within(card(/^L5 /)).queryByText(/has no switch/)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/^Switch added in Garage, /);
    // One undo step.
    act(() => state().undo());
    expect(switchesIn("Garage")).toHaveLength(0);
  });

  it("adds a switch in each room of a card at once, or one light's from the pick list", async () => {
    renderWithToast();
    const kitchen = card(/^L1 /);
    const note = within(kitchen).getByRole("note");
    expect(note).toHaveTextContent("2 lights have no switch");
    await userEvent.click(within(note).getByRole("button", { name: "or pick one" }));
    await userEvent.click(
      within(note).getByRole("button", { name: "Add a switch for Laundry ceiling light" }),
    );
    expect(switchesIn("Laundry")).toHaveLength(1);
    expect(switchesIn("Kitchen")).toHaveLength(0);
    act(() => state().undo());
    await userEvent.click(
      within(within(card(/^L1 /)).getByRole("note")).getByRole("button", {
        name: "Add a switch in each room (2)",
      }),
    );
    expect(switchesIn("Laundry")).toHaveLength(1);
    expect(switchesIn("Kitchen")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      /^2 switches added, one in each room: (Kitchen, Laundry|Laundry, Kitchen)/,
    );
  });

  it("puts the outdoor light's switch inside, by the entrance", async () => {
    renderWithToast();
    await userEvent.click(
      within(within(card(/^L4 /)).getByRole("note")).getByRole("button", { name: "Add switch" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(/, for the outdoor light, inside the entrance door/);
  });

  it("opens the dialog on Switch links from the card, lists lights only, and pins a ticked link on Save", async () => {
    render(<CircuitsPage />);
    await userEvent.click(
      within(within(card(/^L3 /)).getByRole("note")).getByRole("button", { name: "Link switches" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("tab", { name: "Switch links" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(dialog).getByText("Which switch turns on which light")).toBeInTheDocument();
    // Bedroom 1's switch turns on its light; tick Bedroom 2's light too.
    const tick = within(dialog).getByRole("checkbox", {
      name: "Bedroom 1 switch turns on Bedroom 2 ceiling light",
    });
    expect(
      within(dialog).getByRole("checkbox", { name: "Bedroom 1 switch turns on Bedroom 1 ceiling light" }),
    ).toBeChecked();
    expect(within(dialog).getByText(/^1 light has no switch yet\./)).toBeInTheDocument();
    await userEvent.click(tick);
    expect(within(dialog).queryByText(/^1 light has no switch yet\./)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("status")).toHaveTextContent("Save changes 1 switch link.");
    // The Devices tab lists the lights, not the switches.
    await userEvent.click(within(dialog).getByRole("tab", { name: "Devices" }));
    const list = within(dialog).getByRole("tabpanel");
    expect(within(list).queryByText(/Switch/)).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    const [sw] = switchesIn("Bedroom 1");
    const output = plan().switchedOutputs.find((o) => o.switches.some((s) => s.deviceId === sw!.id))!;
    expect(output.locked).toBe(true);
    expect(output.lightIds).toHaveLength(2);
  });

  it("adds a switch from the Switch links tab, for a light no switch turns on", async () => {
    render(<CircuitsPage />);
    await userEvent.click(
      within(within(card(/^L3 /)).getByRole("note")).getByRole("button", { name: "Link switches" }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add a switch for Bedroom 2 ceiling light" }),
    );
    expect(switchesIn("Bedroom 2")).toHaveLength(1);
    expect(within(dialog).getByText(/^Switch added in Bedroom 2, /)).toBeInTheDocument();
    expect(
      within(dialog).getByRole("checkbox", { name: /^Bedroom 2 switch turns on Bedroom 2 ceiling light$/ }),
    ).toBeChecked();
  });
});
