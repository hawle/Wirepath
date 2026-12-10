import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  derive,
  route,
  type Plan,
  type Project,
  type RoutingResult,
} from "@wirepath/engine";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { withoutRuleWarnings } from "../test/ruleChecks.ts";
import { WarningsButton } from "../warnings/WarningsButton.tsx";
import { WarningsDrawer } from "../warnings/WarningsDrawer.tsx";
import { routingStore } from "./routingStore.ts";

let sample: Project;
let clean: Plan;
let result: RoutingResult;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  const unswitched = derive(sample.plan)
    .warnings.filter((w) => w.ruleId === "light-not-switched")
    .map((w) => w.objectIds[0]!);
  clean = withoutRuleWarnings(
    unswitched.reduce((plan, lightId) => applyEdit(plan, { type: "addSwitch", lightId }), sample.plan),
  );
  result = route(buildRoutingInput(clean));
}, 20_000);

const state = () => sessionStore.getState();

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(clean);
  routingStore.setState({ result: null, resultPlan: null, running: false });
});

describe("routing Warnings", () => {
  it("join the Warnings shown once the routing result for the Plan arrives", async () => {
    render(
      <>
        <WarningsButton />
        <WarningsDrawer />
      </>,
    );
    expect(screen.getByRole("button", { name: "Warnings (0)" })).toBeInTheDocument();
    act(() => routingStore.setState({ result, resultPlan: state().plan }));
    // The sample's detached Garage: its Feeder has no way to the house.
    await userEvent.click(screen.getByRole("button", { name: "Warnings (1)" }));
    expect(await screen.findByRole("button", { name: /No route found/ })).toBeInTheDocument();
  });

  it("are not shown for another Plan", () => {
    routingStore.setState({ result, resultPlan: sample.plan });
    render(<WarningsButton />);
    expect(screen.getByRole("button", { name: "Warnings (0)" })).toBeInTheDocument();
  });
});
