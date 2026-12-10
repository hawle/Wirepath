import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { cleanup, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CircuitsPage } from "../circuits/CircuitsPage.tsx";
import { groupingStore } from "../circuits/groups.ts";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { resetLayout } from "../workbench/layoutStore.ts";
import { BomPage } from "./BomPage.tsx";

/* The BOM's Protection section (#271, PRD #256 story 21): per Meter, straight from the Circuits page. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  groupingStore.getState().setGrouping("board");
  routingStore.getState().clearPick();
  state().closeProject();
  state().openProject(sample);
});

const qty = (row: HTMLElement) => Number(/× (\d+)/.exec(row.textContent ?? "")![1]);
const rows = (table: HTMLElement, name: RegExp) =>
  within(table)
    .queryAllByRole("row")
    .filter((r) => name.test(r.getAttribute("aria-label") ?? ""));
const sum = (table: HTMLElement, name: RegExp) => rows(table, name).reduce((s, r) => s + qty(r), 0);

describe("the Protection section", () => {
  it("matches the Circuits page: a main switch, an SPD, its RCDs and an MCB or RCBO per Circuit, per Meter", () => {
    const s4 = state().plan!.circuits.find((c) => c.label === "S4")!;
    state().applyEdit({ type: "setCircuitRcd", circuitId: s4.id, to: "rcbo" });
    state().applyEdit({ type: "addMeter", meterId: "night" });
    const d1 = state().plan!.circuits.find((c) => c.label === "D1")!;
    state().applyEdit({ type: "setCircuitMeter", circuitId: d1.id, meterId: "night" });

    render(<CircuitsPage />);
    const board = (meter: string) => within(screen.getByRole("region", { name: `${meter} Meter board` }));
    const page = (meter: string) => ({
      rcds: board(meter).queryAllByRole("group", { name: /^RCD \d+$/ }).length,
      chips: board(meter).queryAllByRole("button", { name: / on the board$/ }).length,
      rcbo: board(meter)
        .queryAllByRole("group", { name: "RCBO" })
        .flatMap((g) => within(g).queryAllByRole("button")).length,
    });
    const main = page("Main");
    const night = page("Night");
    cleanup();

    render(<BomPage />);
    const section = within(screen.getByRole("region", { name: "Protection" }));
    for (const [meter, counted] of [
      ["Main", main],
      ["Night", night],
    ] as const) {
      const table = section.getByRole("table", { name: `${meter} Meter` });
      expect(sum(table, /^Main switch/), meter).toBe(1);
      expect(sum(table, /^Surge protection/), meter).toBe(1);
      expect(sum(table, /^RCD /), meter).toBe(counted.rcds);
      expect(sum(table, /^MCB /) + sum(table, /^RCBO /), meter).toBe(counted.chips);
      expect(sum(table, /^RCBO /), meter).toBe(counted.rcbo);
    }
    const mainTable = section.getByRole("table", { name: "Main Meter" });
    expect(within(mainTable).getByRole("row", { name: "Main switch 40 A 4P" })).toHaveTextContent("× 1");
    expect(within(mainTable).getByRole("row", { name: "RCBO B16 2P, 30 mA type A" })).toHaveTextContent(
      "for S4",
    );
    const nightTable = section.getByRole("table", { name: "Night Meter" });
    expect(
      within(nightTable).getByRole("row", { name: "Surge protection (SPD) Type 1+2, 1+1" }),
    ).toBeInTheDocument();
    expect(within(nightTable).getByRole("row", { name: "RCD 40 A 2P, 30 mA type A" })).toBeInTheDocument();
  });
});
