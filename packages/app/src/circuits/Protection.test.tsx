import { createMemoryFolder, createProjectFromSample, meterLoads } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { projectSettingsStore } from "../settings/projectSettingsStore.ts";
import { CircuitsPage } from "./CircuitsPage.tsx";

/*
 * Meters, MCBs and phases on the Circuits page (#270, PRD #256 stories 38, 39, 56): the MCB and
 * phase chips on each card (dropdowns), the Circuit Inspector's Meter, Breaker and Phase with a
 * lock each and Unlock all, and the Meter Inspector's phases. Each change is one Plan edit that
 * Locks only its field.
 */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  projectSettingsStore.getState().close();
});

const circuit = (label: string) => state().plan!.circuits.find((c) => c.label === label)!;
const card = (label: string) =>
  within(screen.getAllByRole("article").find((a) => within(a).queryByText(label, { exact: true }))!);
const inspector = () => within(screen.getByRole("complementary", { name: "Inspector" }));
const pick = (code: string) =>
  userEvent.click(screen.getByRole("button", { name: new RegExp(`^Show ${code} .* in the Inspector$`) }));
const protection = () => within(inspector().getByRole("region", { name: "Protection" }));

describe("the MCB and phase chips on a card", () => {
  it("show the MCB and the phase; a 3-phase Circuit is on all three", () => {
    render(<CircuitsPage />);
    const s3 = circuit("S3");
    expect(card("S3").getByRole("button", { name: "S3 breaker: B16" })).toHaveTextContent("B16");
    expect(card("S3").getByRole("button", { name: `S3 phase: L${s3.phase}` })).toBeInTheDocument();
    // The cooktop: 3 poles, no phase to pick.
    expect(card("D2").getByRole("button", { name: "D2 breaker: B16 3P" })).toBeInTheDocument();
    expect(card("D2").queryByRole("button", { name: /^D2 phase/ })).toBeNull();
    expect(card("D2").getByText("L1–L3")).toBeInTheDocument();
  });

  it("change the MCB from its dropdown, Locking only the breaker, as one undo step", async () => {
    render(<CircuitsPage />);
    const edits = state().editCount;
    await userEvent.click(card("S3").getByRole("button", { name: "S3 breaker: B16" }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "C20" }));
    expect(circuit("S3")).toMatchObject({ breaker: { curve: "C", ratingA: 20 }, lockedFields: ["breaker"] });
    expect(state().editCount).toBe(edits + 1);
    expect(card("S3").getByRole("button", { name: "S3 breaker: C20, locked" })).toBeInTheDocument();
    state().undo();
    expect(circuit("S3")).toMatchObject({ breaker: { curve: "B", ratingA: 16 }, lockedFields: [] });
  });

  it("offer the rule set's breaker ratings only, B and C: B10, B16, B20, B25", async () => {
    render(<CircuitsPage />);
    await userEvent.click(card("S3").getByRole("button", { name: "S3 breaker: B16" }));
    const items = (await screen.findAllByRole("menuitemradio")).map((i) => i.textContent);
    expect(items).toEqual(["B10", "B16", "B20", "B25", "C10", "C16", "C20", "C25"]);
  });

  it("change the phase from its dropdown, Locking only the phase", async () => {
    render(<CircuitsPage />);
    const from = circuit("S3").phase!;
    const to = from === 3 ? 1 : 3;
    await userEvent.click(card("S3").getByRole("button", { name: `S3 phase: L${from}` }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: `L${to}` }));
    expect(circuit("S3")).toMatchObject({ phase: to, lockedFields: ["phase"] });
    expect(card("S3").getByRole("button", { name: `S3 phase: L${to}, locked` })).toBeInTheDocument();
  });

  it("name a Circuit's Meter when it is not the main one", () => {
    state().applyEdit({ type: "addMeter", meterId: "night" });
    state().applyEdit({ type: "setCircuitMeter", circuitId: circuit("D1").id, meterId: "night" });
    render(<CircuitsPage />);
    expect(card("D1").getByText("Night")).toBeInTheDocument();
    expect(card("S3").queryByText("Main")).toBeNull();
  });
});

describe("the Circuit Inspector's Protection", () => {
  it("shows Meter, Breaker and Phase, each with an open padlock until set", async () => {
    render(<CircuitsPage />);
    await pick("S3");
    expect(protection().getByRole("combobox", { name: "Meter" })).toHaveValue("main");
    expect(protection().getByRole("combobox", { name: "Breaker" })).toHaveValue("B16");
    expect(protection().getByRole("combobox", { name: "Phase" })).toHaveValue(String(circuit("S3").phase));
    for (const field of ["Meter", "Breaker", "Phase"])
      expect(protection().getByRole("button", { name: `Lock the ${field}` })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    expect(protection().queryByRole("button", { name: /^Unlock all/ })).toBeNull();
  });

  it("Locks only the field a select changes; a padlock locks or unlocks; Unlock all clears them", async () => {
    state().applyEdit({ type: "addMeter", meterId: "night" });
    render(<CircuitsPage />);
    await pick("D1");
    await userEvent.selectOptions(protection().getByRole("combobox", { name: "Meter" }), "night");
    expect(circuit("D1")).toMatchObject({ meterId: "night", phase: 1, lockedFields: ["meter"] });
    expect(protection().getByRole("button", { name: "Unlock the Meter" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // A 1-phase Meter: L1, nothing to pick.
    expect(protection().queryByRole("combobox", { name: "Phase" })).toBeNull();

    await userEvent.selectOptions(protection().getByRole("combobox", { name: "Breaker" }), "C16");
    expect(circuit("D1").lockedFields).toEqual(["meter", "breaker"]);

    await userEvent.click(protection().getByRole("button", { name: "Unlock the Breaker" }));
    expect(circuit("D1").lockedFields).toEqual(["meter"]);
    expect(circuit("D1").breaker.curve).toBe("B");
    await userEvent.click(protection().getByRole("button", { name: "Lock the Breaker" }));
    expect(circuit("D1").lockedFields).toEqual(["meter", "breaker"]);

    await userEvent.click(protection().getByRole("button", { name: "Unlock all (2 locked)" }));
    expect(circuit("D1")).toMatchObject({ meterId: "main", lockedFields: [] });
    state().undo();
    expect(circuit("D1").lockedFields).toEqual(["meter", "breaker"]);
  });

  it("counts the locked fields in Back to suggestions, which clears them", async () => {
    state().applyEdit({ type: "lockCircuitField", circuitId: circuit("S3").id, field: "phase" });
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: /Back to suggestions/ }));
    expect(circuit("S3").lockedFields).toEqual([]);
  });
});

describe("the Meter Inspector", () => {
  it("shows the Meter's phases against its main fuse, and opens Project settings → Supply", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: "Show the Main Meter in the Inspector" }));
    expect(inspector().getByRole("heading", { level: 2, name: "Main Meter" })).toBeInTheDocument();
    const load = meterLoads(state().plan!).get("main")!;
    const phases = within(inspector().getByRole("region", { name: "Phases" }));
    const rows = phases.getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual(
      load.phaseCurrentA.map((a, i) => `L${i + 1}${a.toFixed(1)} A / 25 A`),
    );
    await userEvent.click(inspector().getByRole("button", { name: "Edit Meters in Project settings" }));
    expect(projectSettingsStore.getState()).toMatchObject({ open: true, section: "supply" });
  });
});
