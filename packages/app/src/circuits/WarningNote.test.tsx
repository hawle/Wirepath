import { createMemoryFolder, createProjectFromSample, type Project, type Warning } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { warningEntries } from "../warnings/entries.ts";
import { WarningNote } from "./CircuitCard.tsx";

let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});
beforeEach(() => {
  sessionStore.getState().closeProject();
  sessionStore.getState().openProject(sample);
});

const entry = (warning: Warning) => warningEntries(sessionStore.getState().plan!, [warning], {});

describe("WarningNote (a Circuit card, the Circuit's Inspector)", () => {
  it("shows each fix the Warning offers beside Show on plan, and a fix applies as one Plan edit", async () => {
    const plan = sessionStore.getState().plan!;
    const circuit = plan.circuits[0]!;
    render(
      <WarningNote
        entries={entry({
          ruleId: "x",
          severity: "warning",
          objectIds: [circuit.id],
          message: "Circuit is odd",
          suggestedFix: [
            {
              id: "rename",
              label: "Rename it",
              edit: { type: "setProjectName", name: "Fixed" },
            },
          ],
        })}
      />,
    );
    const note = screen.getByRole("note");
    expect(within(note).getByRole("button", { name: "Show on plan" })).toBeInTheDocument();
    await userEvent.click(within(note).getByRole("button", { name: "Rename it" }));
    expect(sessionStore.getState().plan!.name).toBe("Fixed");
    sessionStore.getState().undo();
    expect(sessionStore.getState().plan!.name).toBe(plan.name);
  });

  it("names a Safety Warning and gives it the red look", () => {
    render(
      <WarningNote
        entries={entry({ ruleId: "x", severity: "error", objectIds: [], message: "Dangerous" })}
      />,
    );
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Safety · Dangerous");
    expect(note.className).toContain("bg-destructive");
  });
});
