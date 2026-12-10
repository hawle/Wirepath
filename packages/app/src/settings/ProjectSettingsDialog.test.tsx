import {
  bom,
  createMemoryFolder,
  createProjectFromSample,
  DEFAULT_BOM_SETTINGS,
  Plan,
} from "@wirepath/engine";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { sessionStore } from "../session/store.ts";
import { ProjectSettingsDialog } from "./ProjectSettingsDialog.tsx";
import { projectSettingsStore } from "./projectSettingsStore.ts";

/* Project settings (#261): one dialog with a section per subject, Routing and BOM so far. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
const routed = Plan.parse(JSON.parse(sampleM5));
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
const settings = () => state().plan!.bomSettings;
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
  projectSettingsStore.getState().close();
});

/** Opens the dialog at a section and waits for its first focus, which would otherwise land mid-typing. */
async function openAt(section?: "routing" | "bom") {
  projectSettingsStore.getState().openAt(section);
  render(<ProjectSettingsDialog />);
  const dialog = screen.getByRole("dialog", { name: "Project settings" });
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
}

async function type(field: HTMLElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, `${text}{Enter}`);
}

describe("Project settings", () => {
  it("has the sections Routing and BOM, opening on Routing", async () => {
    await openAt();
    const dialog = screen.getByRole("dialog", { name: "Project settings" });
    const tabs = within(dialog).getByRole("tablist", { name: "Sections" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual(["Routing", "BOM"]);
    expect(within(dialog).getByRole("tab", { name: "Routing" })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByRole("textbox", { name: "Rooms, Drill point" })).toBeInTheDocument();
  });

  it("opens at a section, and switches between them", async () => {
    await openAt("bom");
    const dialog = screen.getByRole("dialog", { name: "Project settings" });
    expect(within(dialog).getByRole("textbox", { name: "Box slack" })).toHaveValue("200 mm");
    expect(within(dialog).getByRole("textbox", { name: "Board slack" })).toHaveValue("1000 mm");
    expect(within(dialog).getByRole("textbox", { name: "Cable waste" })).toHaveValue("10 %");
    await userEvent.click(within(dialog).getByRole("tab", { name: "Routing" }));
    expect(within(dialog).getByRole("textbox", { name: "Rooms, Drill point" })).toBeInTheDocument();
  });

  it("changing the box slack changes the BOM metres, as one undo step; Reset restores the default", async () => {
    await openAt("bom");
    const before = bom(state().plan!).cable.totalM;
    const reset = screen.getByRole("button", { name: "Box slack: reset to default" });
    expect(reset).toBeDisabled();

    await type(screen.getByRole("textbox", { name: "Box slack" }), "50 cm");
    expect(settings().boxSlackMm).toBe(500);
    expect(screen.getByRole("textbox", { name: "Box slack" })).toHaveValue("500 mm");
    expect(bom(state().plan!).cable.totalM).toBeGreaterThan(before);

    await userEvent.click(reset);
    expect(settings()).toEqual(DEFAULT_BOM_SETTINGS);
    expect(bom(state().plan!).cable.totalM).toBe(before);
    expect(reset).toBeDisabled();
    state().undo();
    expect(settings().boxSlackMm).toBe(500);
  });

  it("reads the waste as percent and keeps the old value for text that is not a setting", async () => {
    await openAt("bom");
    await type(screen.getByRole("textbox", { name: "Cable waste" }), "12,5 %");
    expect(settings().cableWastePercent).toBe(12.5);
    const plan = state().plan;
    await type(screen.getByRole("textbox", { name: "Cable waste" }), "lots");
    await type(screen.getByRole("textbox", { name: "Board slack" }), "-1 m");
    expect(state().plan).toBe(plan);
    await userEvent.click(screen.getByRole("button", { name: "Cable waste: reset to default" }));
    expect(settings().cableWastePercent).toBe(10);
  });

  it("holds the Conduit waste, the fill limits and the grade per place, each with Reset", async () => {
    await openAt("bom");
    expect(screen.getByRole("textbox", { name: "Conduit waste" })).toHaveValue("10 %");
    expect(screen.getByRole("textbox", { name: "Fill limit, 1 cable" })).toHaveValue("53 %");
    expect(screen.getByRole("textbox", { name: "Fill limit, 2 cables" })).toHaveValue("31 %");
    expect(screen.getByRole("textbox", { name: "Fill limit, 3 or more" })).toHaveValue("40 %");
    const attic = screen.getByRole("combobox", { name: "Conduit in the attic" });
    expect(attic).toHaveValue("medium");
    // The attic is walked on: MÜ I or MÜ II, never the very light MÜ III.
    expect(
      within(attic)
        .getAllByRole("option")
        .map((o) => o.getAttribute("value")),
    ).toEqual(["medium", "light"]);

    // MÜ III in the walls: the Drops and Device stubs take MÜ III sizes.
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Conduit in the walls" }),
      "very-light",
    );
    expect(settings().wallConduitDuty).toBe("very-light");
    const segments = bom(state().plan!).segments.segments;
    expect(segments.filter((s) => s.kind === "drop").every((s) => s.conduit?.name.startsWith("MÜ III"))).toBe(
      true,
    );

    // A fill limit is a share of the inner area: over 100 % keeps the old value.
    await type(screen.getByRole("textbox", { name: "Fill limit, 3 or more" }), "120 %");
    expect(settings().fillLimitThreePlusPercent).toBe(40);
    await type(screen.getByRole("textbox", { name: "Fill limit, 3 or more" }), "35");
    expect(settings().fillLimitThreePlusPercent).toBe(35);

    await userEvent.click(screen.getByRole("button", { name: "Conduit in the walls: reset to default" }));
    await userEvent.click(screen.getByRole("button", { name: "Fill limit, 3 or more: reset to default" }));
    expect(settings()).toEqual(DEFAULT_BOM_SETTINGS);
  });
});
