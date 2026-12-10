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
    expect(screen.getByText("L · N · PE · Ls + 1 Spare core")).toBeInTheDocument();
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
    expect(screen.getByText(/\+ 2 Spare cores/)).toBeInTheDocument();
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
});
