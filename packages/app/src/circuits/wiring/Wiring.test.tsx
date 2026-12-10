import { createMemoryFolder, createProjectFromSample, type Plan } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../../session/store.ts";
import { AddSwitchToast } from "../AddSwitch.tsx";
import { CircuitsPage } from "../CircuitsPage.tsx";

/*
 * A Circuit's wiring in the Circuits page's Inspector (PRD #256 story 39; the Milestone 4 Circuit
 * diagram's tree, PRD #172 stories 23–24): boxes in Feeder / Hub link order, chains, switches.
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
/** Show a Plan as it is, without the topology re-proposing it. */
const show = (next: Plan) => state().commitPlan(next);
const edit = (e: Parameters<ReturnType<typeof state>["applyEdit"]>[0]) =>
  expect(state().applyEdit(e)).toBeNull();
const inspector = () => screen.getByRole("complementary", { name: "Inspector" });
/** Pick a Circuit by its card's header; its wiring in the Inspector. */
async function wiring(code: string): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole("button", { name: new RegExp(`^Show ${code} `) }));
  return within(inspector()).getByRole("region", { name: "Wiring" });
}
const rows = (group: HTMLElement) =>
  within(group)
    .queryAllByRole("listitem")
    .map((r) => r.getAttribute("aria-label"));
const row = (group: HTMLElement, name: string) => within(group).getByRole("listitem", { name });
const spaceId = (name: string) => plan().spaces.find((s) => s.name === name)!.id;
const devicesIn = (room: string, type: string) =>
  plan().devices.filter((d) => d.spaceId === spaceId(room) && d.type === type);

describe("a Circuit's wiring in the Inspector", () => {
  it("numbers a Circuit's boxes in Feeder / Hub link order, with the feeder once", async () => {
    render(<CircuitsPage />);
    const bedrooms = await wiring("L3");
    expect(rows(bedrooms)).toEqual(["1, Bedroom 1 box", "2, Bedroom 3 box", "3, Bedroom 2 box"]);
    expect(within(bedrooms).getAllByText("feeder from the board")).toHaveLength(1);
    expect(within(row(bedrooms, "1, Bedroom 1 box")).getByText("feeder from the board")).toBeInTheDocument();
    expect(within(inspector()).getByText("MBCu (NYM-J) 3×1.5 · 3 junction boxes")).toBeInTheDocument();
    // Devices as icon and name.
    expect(row(bedrooms, "1, Bedroom 1 box")).toHaveTextContent(/Light.*Switch/);
  });

  it("draws arrows along a Socket chain, none along a light chain", async () => {
    const socket = devicesIn("Bedroom 1", "socket")[0]!;
    if (socket.mount === "ceiling") throw new Error("a wall socket");
    edit({
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: socket.wallFaceId,
      offsetMm: socket.offsetMm > 1000 ? socket.offsetMm - 600 : socket.offsetMm + 600,
    });
    render(<CircuitsPage />);
    const bedroom = row(await wiring("S3"), "1, Bedroom 1 box");
    expect(within(bedroom).getAllByRole("img", { name: "then" })).toHaveLength(1);
    expect(bedroom).toHaveTextContent(/Socket \d.*Socket \d/);
    expect(within(row(await wiring("L2"), "1, Living box")).queryAllByRole("img", { name: "then" })).toEqual(
      [],
    );
  });

  it("shows a direct Circuit's device on its own cable", async () => {
    render(<CircuitsPage />);
    const oven = await wiring("D3");
    expect(within(oven).getByText("Own cable")).toBeInTheDocument();
    expect(within(oven).getByText("direct from the board")).toBeInTheDocument();
    expect(rows(oven)).toEqual([]);
  });

  it("tags a light no switch turns on, and no switching note without two-way or multi-gang switching", async () => {
    render(<CircuitsPage />);
    // The sample's Bedroom 2 light has no switch; the other two bedrooms' have one.
    const bedrooms = await wiring("L3");
    expect(within(bedrooms).getAllByText("no switch")).toHaveLength(1);
    expect(within(row(bedrooms, "3, Bedroom 2 box")).getByText("no switch")).toBeInTheDocument();
    expect(within(bedrooms).queryByText(/switched by/)).toBeNull();
  });

  it("adds a switch from the no switch tag, and the tag goes", async () => {
    render(
      <>
        <CircuitsPage />
        <AddSwitchToast />
      </>,
    );
    const other = await wiring("L5");
    await userEvent.click(within(other).getByRole("button", { name: "Add a switch for Light, Garage" }));
    expect(devicesIn("Garage", "switch")).toHaveLength(1);
    expect(within(inspector()).getByRole("region", { name: "Wiring" })).not.toHaveTextContent(
      /Garage.*no switch/,
    );
    // The detached Garage has no door: its wall nearest the entrance.
    expect(screen.getByRole("status")).toHaveTextContent(
      "Switch added in Garage, on the wall nearest the entrance·Show on plan",
    );
    act(() => state().undo());
    expect(devicesIn("Garage", "switch")).toHaveLength(0);
  });

  it("notes two-way switching, and drops the tag from the lights it turns on", async () => {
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
    render(<CircuitsPage />);
    const living = row(await wiring("L2"), "1, Living box");
    expect(within(living).getByText("Lights switched by Switch 1 + Switch 2, two-way")).toBeInTheDocument();
    expect(within(living).queryByText("no switch")).toBeNull();
  });

  it("notes what each gang of a multi-gang switch turns on", async () => {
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
    render(<CircuitsPage />);
    const bedroom = row(await wiring("L3"), "1, Bedroom 1 box");
    expect(bedroom).toHaveTextContent("Switch, 2 gangs");
    expect(within(bedroom).getByText("Light switched by gang 1 · gang 2 not linked")).toBeInTheDocument();
  });
});
