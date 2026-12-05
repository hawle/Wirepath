import { createMemoryFolder, createProjectFromSample, DEFAULT_ROUTING_WEIGHTS } from "@wirepath/engine";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { RoutingSettingsDialog } from "./RoutingSettingsDialog.tsx";
import { formatFactor, parseFactor } from "./routingSettings.ts";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
const prefs = () => state().plan!.preferences;
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
});

async function type(field: HTMLElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, `${text}{Enter}`);
}
const open = () => render(<RoutingSettingsDialog open onOpenChange={() => {}} />);

describe("factors", () => {
  it("shows percent as a multiplier and reads typed multipliers", () => {
    expect(formatFactor(40)).toBe("×0.4");
    expect(formatFactor(1000)).toBe("×10");
    expect(formatFactor(125)).toBe("×1.25");
    expect(parseFactor("×0.4")).toBe(40);
    expect(parseFactor("0,4")).toBe(40);
    expect(parseFactor("x10")).toBe(1000);
    expect(parseFactor("0")).toBeNull();
    expect(parseFactor("0.123")).toBeNull();
    expect(parseFactor("fast")).toBeNull();
  });
});

describe("Routing settings", () => {
  it("shows the weights from the cost table, factors as multipliers and costs in the project unit", () => {
    open();
    expect(screen.getByRole("textbox", { name: "Attic, Run beside another cable" })).toHaveValue("×0.4");
    expect(screen.getByRole("textbox", { name: "Attic, Avoid area" })).toHaveValue("×10");
    expect(screen.getByRole("textbox", { name: "Attic, Drill point" })).toHaveValue("3000 mm");
    expect(screen.getByRole("textbox", { name: "Rooms, Run beside another cable" })).toHaveValue("×0.9");
    expect(screen.getByRole("textbox", { name: "Rooms, Drill point" })).toHaveValue("1500 mm");
  });

  it("edits a factor as one setPreferences edit, stored as whole percent, and undoes it", async () => {
    open();
    await type(screen.getByRole("textbox", { name: "Attic, Run beside another cable" }), "0.25");
    expect(prefs().routingWeights.attic.sharedEdgePercent).toBe(25);
    expect(screen.getByRole("textbox", { name: "Attic, Run beside another cable" })).toHaveValue("×0.25");
    state().undo();
    expect(prefs().routingWeights.attic.sharedEdgePercent).toBe(40);
  });

  it("edits a cost typed in the project unit, in whole mm", async () => {
    open();
    await type(screen.getByRole("textbox", { name: "Rooms, Drill point" }), "2 m");
    expect(prefs().routingWeights.room.drillPoint).toBe(2000);
    await type(screen.getByRole("textbox", { name: "Attic, 90° bend" }), "50 cm");
    expect(prefs().routingWeights.attic.bend90).toBe(500);
  });

  it("keeps the old value when the text is not a valid weight", async () => {
    open();
    const before = state().plan;
    await type(screen.getByRole("textbox", { name: "Attic, Avoid area" }), "0");
    await type(screen.getByRole("textbox", { name: "Attic, Drill point" }), "lots");
    expect(state().plan).toBe(before);
  });

  it("resets every weight to the defaults in one step, and leaves the Wall-zone default alone", async () => {
    open();
    await type(screen.getByRole("textbox", { name: "Rooms, Drill point" }), "2 m");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Wall-zone default" }), "vertical");
    const reset = screen.getByRole("button", { name: "Reset to defaults" });
    await userEvent.click(reset);
    expect(prefs().routingWeights).toEqual(DEFAULT_ROUTING_WEIGHTS);
    expect(prefs().wallZoneDefault).toBe("vertical");
    expect(reset).toBeDisabled();
    state().undo();
    expect(prefs().routingWeights.room.drillPoint).toBe(2000);
  });

  it("sets the project Wall-zone default", async () => {
    open();
    const select = screen.getByRole("combobox", { name: "Wall-zone default" });
    expect(select).toHaveValue("vertical+upper");
    await userEvent.selectOptions(select, "vertical+lower");
    expect(prefs().wallZoneDefault).toBe("vertical+lower");
    state().undo();
    expect(prefs().wallZoneDefault).toBe("vertical+upper");
  });
});
