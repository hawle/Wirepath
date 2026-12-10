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
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { routingStore } from "./routingStore.ts";

/** The sample house, routed. */
let sample: Project;
let routed: Plan;
let result: RoutingResult;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs });
}, 20_000);

const state = () => sessionStore.getState();
const routing = () => routingStore.getState();

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
  routingStore.setState({ routesOn: true, result, resultPlan: routed, running: false });
  routing().clearPick();
});

/** Pick the first Route leg of a cable of this kind whose type is `type`, with only that cable. */
function pickCable(kind: string, type: string) {
  const cable = routed.cables.find((c) => c.kind === kind && c.type === type)!;
  const leg = routed.routeLegs.find(
    (l) => l.routeId === routed.routes.find((r) => r.cableId === cable.id)!.id,
  )!;
  act(() =>
    routing().pick({ kind: "run", legId: leg.id, a: leg.path[0]!, b: leg.path[1]!, cableIds: [cable.id] }),
  );
  return cable;
}
/** The Conductor list's rows as "role colour" text. */
const conductorRows = () =>
  within(screen.getByRole("list", { name: "Conductors" }))
    .getAllByRole("listitem")
    .map((li) => li.textContent);
const current = (id: string) => state().plan!.cables.find((c) => c.id === id)!;

describe("a picked cable's type in the Plan Inspector", () => {
  it("shows the proposed type, the types that fit, its roles and no lock", () => {
    pickCable("switch-cable", "nym-j-5x1.5");
    render(<Inspector />);
    const select = screen.getByRole("combobox", { name: "Cable type" });
    expect(select).toHaveDisplayValue("MBCu (NYM-J) 5×1.5");
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["MBCu (NYM-J) 5×1.5", "MBCu (NYM-J) 7×1.5"]);
    expect(conductorRows()).toEqual(["L brown", "N blue", "PE green-yellow", "Ls black", "Spare core grey"]);
    expect(screen.getByRole("button", { name: "Lock cable type" })).toHaveAttribute("aria-pressed", "false");
  });

  it("locks the proposed type as it is with the open padlock", async () => {
    const user = userEvent.setup();
    const cable = pickCable("switch-cable", "nym-j-5x1.5");
    render(<Inspector />);
    await user.click(screen.getByRole("button", { name: "Lock cable type" }));
    expect(current(cable.id)).toMatchObject({ type: "nym-j-5x1.5", locked: true });
    expect(screen.getByRole("button", { name: "Unlock cable type" })).toHaveAttribute("aria-pressed", "true");
  });

  it("locks a bigger type picked by hand, shows its Spare cores, and Unlock gives it back", async () => {
    const user = userEvent.setup();
    const cable = pickCable("chain-hop", "nym-j-3x1.5");
    render(<Inspector />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Cable type" }), "nym-j-5x1.5");
    expect(current(cable.id)).toMatchObject({ type: "nym-j-5x1.5", locked: true });
    expect(conductorRows().filter((r) => r.startsWith("Spare core"))).toEqual([
      "Spare core brown",
      "Spare core grey",
    ]);
    await user.click(screen.getByRole("button", { name: "Unlock cable type" }));
    expect(current(cable.id)).toMatchObject({ type: "nym-j-3x1.5", locked: false });
    expect(screen.queryByRole("button", { name: "Unlock cable type" })).toBeNull();
  });

  it("keeps a locked type with too few cores in the list and says so", () => {
    const cable = pickCable("switch-cable", "nym-j-5x1.5");
    act(() => {
      state().applyEdit({ type: "setCableType", cableId: cable.id, typeId: "nym-j-3x1.5" });
    });
    render(<Inspector />);
    expect(screen.getByRole("combobox", { name: "Cable type" })).toHaveDisplayValue("MBCu (NYM-J) 3×1.5");
    expect(screen.getByText("Too few cores: 4 roles on a 3-core cable")).toBeInTheDocument();
  });

  it("lists a 7-core's numbered black cores, N on core 1 with a blue mark", async () => {
    const user = userEvent.setup();
    pickCable("switch-cable", "nym-j-5x1.5");
    render(<Inspector />);
    await user.selectOptions(screen.getByRole("combobox", { name: "Cable type" }), "nym-j-7x1.5");
    expect(conductorRows()).toEqual([
      "L black 2",
      "N black 1 · blue mark",
      "PE green-yellow",
      "Ls black 3",
      "Spare core black 4",
      "Spare core black 5",
      "Spare core black 6",
    ]);
  });
});

describe("Single cores in the Plan Inspector", () => {
  it("is off for a Sheathed cable", () => {
    pickCable("switch-cable", "nym-j-5x1.5");
    render(<Inspector />);
    expect(screen.getByRole("switch", { name: "Single cores" })).not.toBeChecked();
  });

  it("switches the cable to Single cores, Locked: one wire per role, no Spare cores", async () => {
    const user = userEvent.setup();
    const cable = pickCable("switch-cable", "nym-j-5x1.5");
    render(<Inspector />);
    await user.click(screen.getByRole("switch", { name: "Single cores" }));
    expect(current(cable.id)).toMatchObject({ type: "h07v-u-1.5", locked: true });
    expect(screen.getByRole("switch", { name: "Single cores" })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Cable type" })).toHaveDisplayValue("MCu (H07V-U) 1.5");
    expect(conductorRows()).toEqual(["L brown", "N blue", "PE green-yellow", "Ls black"]);
    expect(screen.getByRole("button", { name: "Unlock cable type" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switching off gives the cable back to the proposal, Sheathed again", async () => {
    const user = userEvent.setup();
    const cable = pickCable("switch-cable", "nym-j-5x1.5");
    render(<Inspector />);
    await user.click(screen.getByRole("switch", { name: "Single cores" }));
    await user.click(screen.getByRole("switch", { name: "Single cores" }));
    expect(current(cable.id)).toMatchObject({ type: "nym-j-5x1.5", locked: false });
    expect(conductorRows()).toContain("Spare core grey");
  });

  it("is one undo step", async () => {
    const user = userEvent.setup();
    const cable = pickCable("switch-cable", "nym-j-5x1.5");
    render(<Inspector />);
    await user.click(screen.getByRole("switch", { name: "Single cores" }));
    act(() => state().undo());
    expect(current(cable.id)).toMatchObject({ type: "nym-j-5x1.5", locked: false });
  });
});
