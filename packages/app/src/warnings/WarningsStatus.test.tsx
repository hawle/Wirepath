import { createMemoryFolder, createProjectFromSample, type Plan, type Project } from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { committedPlan } from "./useWarnings.ts";
import { WarningsStatus } from "./WarningsStatus.tsx";

let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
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
});

describe("warnings count in the status bar", () => {
  it("says there are no warnings when the Plan breaks no rule", () => {
    render(<WarningsStatus />);
    expect(screen.getByRole("button", { name: "No warnings" })).toBeInTheDocument();
  });

  it("counts a missing main board as a note", () => {
    act(() => state().commitPlan(withoutBoard(sample.plan)));
    render(<WarningsStatus />);
    expect(screen.getByRole("button", { name: "1 note" })).toBeInTheDocument();
  });

  it("opens a list grouped by Level, and project-wide Warnings are listed under Project", async () => {
    act(() => state().commitPlan(withoutBoard(sample.plan)));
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
    act(() => state().commitPlan(withoutBoard(sample.plan)));
    render(<WarningsStatus />);
    await userEvent.click(screen.getByRole("button", { name: "1 note" }));
    await userEvent.click(screen.getByRole("button", { name: /No main board/ }));
    expect(state().tool).toBe("device");
    expect(screen.queryByRole("dialog", { name: "Warnings" })).not.toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    render(<WarningsStatus />);
    await userEvent.click(screen.getByRole("button", { name: "No warnings" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Warnings" })).not.toBeInTheDocument();
  });

  it("keeps the count of the committed Plan while a gesture is open, and updates when it ends", () => {
    render(<WarningsStatus />);
    act(() => {
      state().beginGesture();
      state().previewPlan(withoutBoard(sample.plan));
    });
    expect(committedPlan(state())).toBe(sample.plan);
    expect(screen.getByRole("button", { name: "No warnings" })).toBeInTheDocument();
    act(() => state().endGesture());
    expect(screen.getByRole("button", { name: "1 note" })).toBeInTheDocument();
  });
});
