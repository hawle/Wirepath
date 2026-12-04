import {
  applyEdit,
  createMemoryFolder,
  createProjectFromSample,
  derive,
  type Plan,
  type Project,
} from "@wirepath/engine";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { deviceOptions } from "../tools/device/state.ts";
import { committedPlan } from "./useWarnings.ts";
import { WarningsStatus } from "./WarningsStatus.tsx";

let sample: Project;
/** The sample house with a switch for each light it leaves unswitched: a Plan that breaks no rule. */
let clean: Plan;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  const unswitched = derive(sample.plan)
    .warnings.filter((w) => w.ruleId === "light-not-switched")
    .map((w) => w.objectIds[0]!);
  clean = unswitched.reduce((plan, lightId) => applyEdit(plan, { type: "addSwitch", lightId }), sample.plan);
});

const state = () => sessionStore.getState();
const withoutBoard = (plan: Plan): Plan => ({
  ...plan,
  devices: plan.devices.filter(
    (d) => plan.catalog.deviceTypes.find((t) => t.id === d.type)?.kind !== "board",
  ),
});

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(clean);
});

describe("warnings count in the status bar", () => {
  it("says there are no warnings when the Plan breaks no rule", () => {
    render(<WarningsStatus />);
    expect(screen.getByRole("button", { name: "No warnings" })).toBeInTheDocument();
  });

  it("counts the Warnings a change to the house causes: a deleted Wall face leaves its partner unpaired", () => {
    // wall-face-5 is the outer face of the first top Wall; its partner, the inner face, stays.
    const changed = applyEdit(clean, { type: "deleteWallFaces", faceIds: ["wall-face-5"] });
    const count = derive(changed).warnings.filter((w) => w.severity === "warning").length;
    expect(count).toBeGreaterThan(0);
    act(() => state().commitPlan(changed));
    render(<WarningsStatus />);
    expect(
      screen.getByRole("button", { name: `${count} ${count === 1 ? "warning" : "warnings"}` }),
    ).toBeInTheDocument();
  });

  it("counts a missing main board as a note", () => {
    act(() => state().commitPlan(withoutBoard(clean)));
    render(<WarningsStatus />);
    expect(screen.getByRole("button", { name: "1 note" })).toBeInTheDocument();
  });

  it("opens a list grouped by Level, and project-wide Warnings are listed under Project", async () => {
    act(() => state().commitPlan(withoutBoard(clean)));
    render(<WarningsStatus />);
    await userEvent.click(screen.getByRole("button", { name: "1 note" }));
    const list = screen.getByRole("dialog", { name: "Warnings" });
    const group = within(list).getByRole("region", { name: "Project" });
    expect(within(group).getByRole("button", { name: /No main board/ })).toHaveTextContent("note");
  });

  it("shows an empty message in the list when there is nothing to fix", async () => {
    render(<WarningsStatus />);
    await userEvent.click(screen.getByRole("button", { name: "No warnings" }));
    expect(screen.getByText("No warnings. The plan breaks no rule.")).toBeInTheDocument();
  });

  it("a row for the missing main board arms the Device tool and closes the list", async () => {
    deviceOptions.getState().setType("socket");
    act(() => state().commitPlan(withoutBoard(clean)));
    render(<WarningsStatus />);
    await userEvent.click(screen.getByRole("button", { name: "1 note" }));
    await userEvent.click(screen.getByRole("button", { name: /No main board/ }));
    expect(state().tool).toBe("device");
    // ...with the board type armed, whatever type was armed before.
    expect(deviceOptions.getState().typeId).toBe("board");
    expect(screen.queryByRole("dialog", { name: "Warnings" })).not.toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    render(<WarningsStatus />);
    await userEvent.click(screen.getByRole("button", { name: "No warnings" }));
    await userEvent.keyboard("{Escape}");
    // The popup unmounts once its exit animation has ended, a frame later.
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Warnings" })).not.toBeInTheDocument());
  });

  it("keeps the count of the committed Plan while a gesture is open, and updates when it ends", () => {
    render(<WarningsStatus />);
    act(() => {
      state().beginGesture();
      state().previewPlan(withoutBoard(clean));
    });
    expect(committedPlan(state())).toBe(clean);
    expect(screen.getByRole("button", { name: "No warnings" })).toBeInTheDocument();
    act(() => state().endGesture());
    expect(screen.getByRole("button", { name: "1 note" })).toBeInTheDocument();
  });
});
