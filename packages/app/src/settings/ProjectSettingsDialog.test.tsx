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

/* Project settings (#261): one dialog with a section per subject: Supply (#270), Rules (#268), BOM and Routing. */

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
async function openAt(section?: "supply" | "rules" | "routing" | "bom") {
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
  it("has the sections Supply, Rules, BOM and Routing, opening on Supply", async () => {
    await openAt();
    const dialog = screen.getByRole("dialog", { name: "Project settings" });
    const tabs = within(dialog).getByRole("tablist", { name: "Sections" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual(["Supply", "Rules", "BOM", "Routing"]);
    expect(within(dialog).getByRole("tab", { name: "Supply" })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByRole("textbox", { name: "Main Meter: main fuse" })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("tab", { name: "Rules" }));
    expect(within(dialog).getByRole("textbox", { name: "Outlets per Circuit" })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("tab", { name: "Routing" }));
    expect(within(dialog).getByRole("textbox", { name: "Rooms, Drill point" })).toBeInTheDocument();
  });

  it("lists the Meters in Supply: the main Meter always, Night, H-tariff and Other added and removed", async () => {
    await openAt("supply");
    const meters = () => state().plan!.meters;
    const phases = (name: string) => screen.getByRole("combobox", { name: `${name} Meter: phases` });
    const fuse = (name: string) => screen.getByRole("textbox", { name: `${name} Meter: main fuse` });
    expect(phases("Main")).toHaveValue("3");
    expect(fuse("Main")).toHaveValue("25 A");
    expect(screen.queryByRole("button", { name: "Remove the Main Meter" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Add the Night Meter" }));
    expect(meters()).toEqual([
      { id: "main", phases: 3, mainFuseA: 25 },
      { id: "night", phases: 1, mainFuseA: 16 },
    ]);
    expect(screen.queryByRole("button", { name: "Add the Night Meter" })).toBeNull();
    expect(fuse("Night")).toHaveValue("16 A");

    await userEvent.selectOptions(phases("Night"), "3");
    expect(meters()[1]!.phases).toBe(3);
    await type(fuse("Night"), "32");
    expect(meters()[1]!.mainFuseA).toBe(32);
    // Not a fuse rating: nothing changes.
    const plan = state().plan;
    await type(fuse("Night"), "lots");
    expect(state().plan).toBe(plan);
    state().undo();
    expect(meters()[1]!.mainFuseA).toBe(16);

    await userEvent.click(screen.getByRole("button", { name: "Remove the Night Meter" }));
    expect(meters().map((m) => m.id)).toEqual(["main"]);
    state().undo();
    expect(meters().map((m) => m.id)).toEqual(["main", "night"]);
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

  it("shows the Rules defaults in grey; an override gets a dot and a Reset, and splits the Circuits", async () => {
    await openAt("rules");
    const field = (name: string) => screen.getByRole("textbox", { name });
    expect(field("Diversity factor, sockets")).toHaveValue("0.5");
    expect(field("Diversity factor, lights")).toHaveValue("1");
    expect(field("Diversity factor, dedicated")).toHaveValue("1");
    expect(field("Outlets per Circuit")).toHaveValue("6");
    expect(field("Load margin")).toHaveValue("0.8");
    for (const name of ["Diversity factor, sockets", "Outlets per Circuit", "Load margin"])
      expect(field(name)).toHaveAttribute("data-inherited", "true");
    const note = () => document.querySelector('[data-rule-note="outlets-per-circuit.maxOutletsGeneral"]')!;
    expect(note().textContent).toBe("default");
    expect(screen.queryByRole("button", { name: "Outlets per Circuit: reset to default" })).toBeNull();

    // The sample (as accepted): Kitchen and Bedrooms sockets have 4 Outlets each, over a limit of 3.
    const circuits = state().plan!.circuits.length;
    await type(field("Outlets per Circuit"), "3");
    expect(state().plan!.ruleSet.overrides).toEqual({ "outlets-per-circuit.maxOutletsGeneral": 3 });
    expect(state().plan!.ruleSet.rules.find((r) => r.id === "outlets-per-circuit")!.params).toEqual({
      maxOutletsGeneral: 6,
    });
    expect(state().plan!.circuits.length).toBeGreaterThan(circuits);
    expect(field("Outlets per Circuit")).toHaveValue("3");
    expect(field("Outlets per Circuit")).not.toHaveAttribute("data-inherited");
    expect(note().textContent).toContain("●");
    expect(note().textContent).toContain("default 6");

    await type(field("Diversity factor, sockets"), "0,7");
    expect(state().plan!.ruleSet.overrides.diversitySockets).toBe(0.7);
    // Out of range or not a number: nothing changes.
    const plan = state().plan;
    await type(field("Diversity factor, sockets"), "2");
    await type(field("Load margin"), "lots");
    expect(state().plan).toBe(plan);

    await userEvent.click(screen.getByRole("button", { name: "Outlets per Circuit: reset to default" }));
    expect(state().plan!.ruleSet.overrides).toEqual({ diversitySockets: 0.7 });
    expect(field("Outlets per Circuit")).toHaveValue("6");
    expect(note().textContent).toBe("default");
    state().undo();
    expect(state().plan!.ruleSet.overrides["outlets-per-circuit.maxOutletsGeneral"]).toBe(3);
  });

  it("holds RCD groups | RCBO per circuit, Circuits per RCD and the RCD rating in Rules (#271)", async () => {
    await openAt("rules");
    const rcds = within(screen.getByRole("region", { name: "RCDs" }));
    expect(rcds.getByRole("textbox", { name: "Circuits per RCD" })).toHaveValue("6");
    await type(rcds.getByRole("textbox", { name: "RCD rating (A)" }), "63");
    expect(state().plan!.rcdGroups.every((g) => g.ratingA === 63)).toBe(true);
    await userEvent.click(rcds.getByRole("switch", { name: "RCBO per circuit" }));
    expect(state().plan!.ruleSet.rcboPerCircuit).toBe(true);
    expect(state().plan!.circuits.every((c) => c.rcd === "rcbo")).toBe(true);
  });

  it("holds every rule number of the checks, each with its default and a Reset (#274)", async () => {
    await openAt("rules");
    const row = (group: string, name: string) =>
      within(screen.getByRole("region", { name: group })).getByRole("textbox", { name });
    expect(row("Voltage drop", "Drop limit, lights (%)")).toHaveValue("3");
    expect(row("Voltage drop", "Drop limit, other (%)")).toHaveValue("5");
    expect(row("Voltage drop", "Upstream drop (%)")).toHaveValue("1");
    expect(row("Breaker and Cross-section", "Minimum for B10 (mm²)")).toHaveValue("1.5");
    expect(row("Breaker and Cross-section", "Minimum for B16 (mm²)")).toHaveValue("2.5");
    expect(row("Breaker and Cross-section", "Minimum for B20 (mm²)")).toHaveValue("4");
    expect(row("Breaker and Cross-section", "Minimum for B25 (mm²)")).toHaveValue("4");
    const limit = row("Phases", "Phase imbalance limit (kVA)");
    expect(limit).toHaveValue("4.6");
    expect(limit).toHaveAttribute("data-inherited", "true");
    await type(limit, "6");
    expect(state().plan!.ruleSet.overrides).toEqual({ "phase-balance.maxImbalanceKva": 6 });
    const note = document.querySelector('[data-rule-note="phase-balance.maxImbalanceKva"]')!;
    expect(note.textContent).toContain("default 4.6");
    await userEvent.click(
      screen.getByRole("button", { name: "Phase imbalance limit (kVA): reset to default" }),
    );
    expect(state().plan!.ruleSet.overrides).toEqual({});
  });

  it("lists the Unverified rules, each confirmed for this project with Confirm, and taken back (#274)", async () => {
    await openAt("rules");
    const list = within(screen.getByRole("region", { name: "Unverified rules" }));
    const rule = (id: string) => document.querySelector(`[data-rule="${id}"]`) as HTMLElement;
    expect(rule("phase-balance")).toHaveTextContent("Phase imbalance");
    expect(rule("phase-balance")).toHaveTextContent("Unverified");
    expect(rule("main-fuse")).toBeNull();
    await userEvent.click(list.getByRole("button", { name: "Confirm Phase imbalance" }));
    expect(state().plan!.ruleSet.confirmed).toEqual(["phase-balance"]);
    expect(rule("phase-balance")).toHaveTextContent("Confirmed");
    expect(rule("phase-balance")).not.toHaveTextContent("Unverified");
    await userEvent.click(
      list.getByRole("button", { name: "Take back the confirmation of Phase imbalance" }),
    );
    expect(state().plan!.ruleSet.confirmed).toEqual([]);
    // Confirm is one undo step.
    await userEvent.click(list.getByRole("button", { name: "Confirm IP rating by room type" }));
    expect(state().plan!.ruleSet.confirmed).toEqual(["ip-rating-by-room-type"]);
    state().undo();
    expect(state().plan!.ruleSet.confirmed).toEqual([]);
  });
});
