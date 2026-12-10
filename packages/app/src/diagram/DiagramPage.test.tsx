import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { AddSwitchToast } from "../circuits/AddSwitch.tsx";
import { DiagramPage } from "./DiagramPage.tsx";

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
/** Show a Plan as it is, without the topology re-proposing it. */
const show = (next: Plan) => state().commitPlan(next);
const edit = (e: Parameters<ReturnType<typeof state>["applyEdit"]>[0]) =>
  expect(state().applyEdit(e)).toBeNull();
const circuit = (name: RegExp) => screen.getByRole("group", { name });
const rows = (group: HTMLElement) =>
  within(group)
    .queryAllByRole("listitem")
    .map((r) => r.getAttribute("aria-label"));
const row = (group: HTMLElement, name: string) => within(group).getByRole("listitem", { name });
const spaceId = (name: string) => plan().spaces.find((s) => s.name === name)!.id;
const devicesIn = (room: string, type: string) =>
  plan().devices.filter((d) => d.spaceId === spaceId(room) && d.type === type);

describe("Circuit diagram tab", () => {
  it("hangs the Circuits off the main board, in board order", () => {
    render(<DiagramPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Board tree" })).toBeInTheDocument();
    const board = plan().devices.find((d) => d.type === "board")!;
    const room = plan().spaces.find((s) => s.id === board.spaceId)!.name;
    expect(screen.getByText(`${room} · 14 circuits`)).toBeInTheDocument();
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual([
      "L1 Lighting – Kitchen/Dining",
      "L2 Lighting – Living/Bath",
      "L3 Lighting – Bedrooms",
      "L4 Lighting – Outdoor",
      "L5 Lighting – Other",
      "S1 Sockets – Kitchen counter",
      "S2 Sockets – Living/Dining",
      "S3 Sockets – Bedrooms",
      "S4 Sockets – Bathroom",
      "S5 Sockets – Other",
      "D1 Washing machine",
      "D2 Cooktop (3-phase)",
      "D3 Oven",
      "D4 Dishwasher",
    ]);
  });

  it("numbers a Circuit's boxes in Feeder / Hub link order, with the feeder once", () => {
    render(<DiagramPage />);
    const bedrooms = circuit(/^L3 /);
    expect(rows(bedrooms)).toEqual(["1, Bedroom 1 box", "2, Bedroom 3 box", "3, Bedroom 2 box"]);
    expect(within(bedrooms).getAllByText("feeder from the board")).toHaveLength(1);
    expect(within(row(bedrooms, "1, Bedroom 1 box")).getByText("feeder from the board")).toBeInTheDocument();
    expect(within(bedrooms).getByText("MBCu (NYM-J) 3×1.5 · 3 boxes")).toBeInTheDocument();
    // Devices as icon and name.
    expect(row(bedrooms, "1, Bedroom 1 box")).toHaveTextContent(/Light.*Switch/);
  });

  it("draws arrows along a Socket chain", () => {
    const socket = devicesIn("Bedroom 1", "socket")[0]!;
    if (socket.mount === "ceiling") throw new Error("a wall socket");
    edit({
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: socket.wallFaceId,
      offsetMm: socket.offsetMm > 1000 ? socket.offsetMm - 600 : socket.offsetMm + 600,
    });
    render(<DiagramPage />);
    const bedroom = row(circuit(/^S3 /), "1, Bedroom 1 box");
    expect(within(bedroom).getAllByRole("img", { name: "then" })).toHaveLength(1);
    expect(bedroom).toHaveTextContent(/Socket \d.*Socket \d/);
    // Light chains have no arrows.
    expect(within(row(circuit(/^L2 /), "1, Living box")).queryAllByRole("img", { name: "then" })).toEqual([]);
  });

  it("shows a direct Circuit's device on its own cable", () => {
    render(<DiagramPage />);
    const oven = circuit(/^D3 /);
    expect(within(oven).getByText("direct from the board")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand D3 Oven" })).toHaveAttribute("aria-expanded", "false");
  });

  it("collapses and expands Circuits", async () => {
    render(<DiagramPage />);
    const bedrooms = circuit(/^L3 /);
    await userEvent.click(screen.getByRole("button", { name: "Collapse L3 Lighting – Bedrooms" }));
    expect(rows(bedrooms)).toEqual([]);
    expect(within(bedrooms).getByText("3 boxes · 5 devices")).toBeInTheDocument();
    // Dedicated and direct Circuits start closed.
    expect(rows(circuit(/^D1 /))).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(rows(bedrooms)).toHaveLength(3);
    expect(rows(circuit(/^D1 /))).toEqual(["1, Laundry box"]);
    await userEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryAllByRole("listitem")).toEqual([]);
  });

  it("tags every light no switch turns on, and no switching note without two-way or multi-gang switching", () => {
    render(<DiagramPage />);
    // The sample's Kitchen, Laundry, Bedroom 2, Garage and outdoor lights have no switch.
    expect(screen.getAllByText("no switch")).toHaveLength(5);
    expect(screen.queryByText(/switched by/)).toBeNull();
  });

  it("adds a switch from the no switch tag, and the tag goes", async () => {
    render(
      <>
        <DiagramPage />
        <AddSwitchToast />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add a switch for Light, Garage" }));
    expect(devicesIn("Garage", "switch")).toHaveLength(1);
    expect(screen.getAllByText("no switch")).toHaveLength(4);
    // The detached Garage has no door: its wall nearest the entrance.
    expect(screen.getByRole("status")).toHaveTextContent(
      "Switch added in Garage, on the wall nearest the entrance·Show on plan",
    );
    // One undo step takes it away again.
    act(() => state().undo());
    expect(devicesIn("Garage", "switch")).toHaveLength(0);
  });

  it("notes two-way switching, and drops the tag from the lights it turns on", () => {
    const [existing] = devicesIn("Living", "switch");
    if (existing === undefined || existing.mount === "ceiling") throw new Error("a wall switch");
    edit({
      type: "addDevice",
      deviceType: "switch",
      mount: "wall",
      wallFaceId: existing.wallFaceId,
      offsetMm: existing.offsetMm > 1000 ? existing.offsetMm - 500 : existing.offsetMm + 500,
    });
    const switches = devicesIn("Living", "switch");
    const lights = plan().devices.filter(
      (d) => d.spaceId === spaceId("Living") && d.type.startsWith("light"),
    );
    const circuitId = plan().circuits.find((c) => c.deviceIds.includes(lights[0]!.id))!.id;
    show({
      ...plan(),
      switchedOutputs: [
        {
          id: "switched-output-1",
          circuitId,
          lightIds: lights.map((l) => l.id),
          switches: switches.map((s) => ({ deviceId: s.id, gang: 1 })),
          mode: "travelers",
          locked: true,
        },
      ],
    });
    render(<DiagramPage />);
    const living = row(circuit(/^L2 /), "1, Living box");
    expect(within(living).getByText("Lights switched by Switch 1 + Switch 2, two-way")).toBeInTheDocument();
    expect(within(living).queryByText("no switch")).toBeNull();
  });

  it("notes what each gang of a multi-gang switch turns on", () => {
    const [sw] = devicesIn("Bedroom 1", "switch");
    edit({ type: "updateDevice", deviceId: sw!.id, changes: { overrides: { gangs: 2 } } });
    const [light] = plan().devices.filter(
      (d) => d.spaceId === spaceId("Bedroom 1") && d.type.startsWith("light"),
    );
    const circuitId = plan().circuits.find((c) => c.deviceIds.includes(light!.id))!.id;
    show({
      ...plan(),
      switchedOutputs: [
        {
          id: "switched-output-1",
          circuitId,
          lightIds: [light!.id],
          switches: [{ deviceId: sw!.id, gang: 1 }],
          mode: "travelers",
          locked: true,
        },
      ],
    });
    render(<DiagramPage />);
    const bedroom = row(circuit(/^L3 /), "1, Bedroom 1 box");
    expect(bedroom).toHaveTextContent("Switch, 2 gangs");
    expect(within(bedroom).getByText("Light switched by gang 1 · gang 2 not linked")).toBeInTheDocument();
  });

  it("counts the devices on no Circuit in a pill that lists them", async () => {
    const { unmount } = render(<DiagramPage />);
    expect(screen.getByRole("button", { name: "Not on a circuit: 0" })).toBeInTheDocument();
    unmount();

    const socket = plan().devices.find((d) => d.type === "socket")!;
    show({
      ...plan(),
      circuits: plan().circuits.map((c) => ({
        ...c,
        deviceIds: c.deviceIds.filter((id) => id !== socket.id),
      })),
    });
    render(<DiagramPage />);
    const pill = screen.getByRole("button", { name: "Not on a circuit: 1" });
    expect(pill).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(pill);
    const list = screen.getByRole("region", { name: "Not on a circuit" });
    const room = plan().spaces.find((s) => s.id === socket.spaceId)!.name;
    expect(list).toHaveTextContent(`Socket${room}`);
  });
});
