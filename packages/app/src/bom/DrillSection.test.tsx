import { bom, createMemoryFolder, createProjectFromSample, Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { resetLayout } from "../workbench/layoutStore.ts";
import { BomPage } from "./BomPage.tsx";

/* The BOM's Drill points section (#267): a row per kind and drill size, and the totals cell. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
const routed = Plan.parse(JSON.parse(sampleM5));
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  routingStore.getState().clearPick();
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
});

const KIND = { ceiling: "Ceiling", "partition-wall": "Partition wall", "exterior-wall": "Exterior wall" };

describe("BOM: Drill points", () => {
  it("lists a row per kind and drill size, `Ceiling, Ø 26 drill × 15`, kinds in order", () => {
    render(<BomPage />);
    const section = screen.getByRole("region", { name: "Drill points" });
    expect(section).toHaveAttribute("id", "bom-drills");
    const { rows } = bom(routed).drills;
    expect(rows.length).toBeGreaterThan(2);
    const shown = within(section).getAllByRole("row", { name: /drill/ });
    expect(shown.map((r) => r.getAttribute("aria-label"))).toEqual(
      rows.map((r) => `${KIND[r.kind]}, Ø ${r.drillMm} drill`),
    );
    // The first sample row: 15 ceiling holes of Ø 26.
    expect(rows[0]).toMatchObject({ kind: "ceiling", drillMm: 26, holes: 15 });
    expect(shown[0]).toHaveTextContent("Ceiling");
    expect(shown[0]).toHaveTextContent("Ø 26 drill");
    expect(shown[0]).toHaveTextContent("× 15");
  });

  it("puts the number of Drill points in the totals row and the contents rail", () => {
    render(<BomPage />);
    const total = String(bom(routed).drills.points.length);
    const totals = screen.getByRole("list", { name: "Totals" });
    expect(within(totals).getByRole("listitem", { name: "Drill points" })).toHaveTextContent(
      `Drill points${total}`,
    );
    const rail = screen.getByRole("navigation", { name: "BOM sections" });
    const link = within(rail).getByRole("link", { name: /Drill points/ });
    expect(link).toHaveAttribute("href", "#bom-drills");
    expect(link).toHaveTextContent(`Drill points${total}`);
  });

  it("says so when no cable is routed", () => {
    state().commitPlan({ ...routed, routes: [], routeLegs: [] });
    render(<BomPage />);
    const section = screen.getByRole("region", { name: "Drill points" });
    expect(within(section).getByText("No cable is routed yet.")).toBeInTheDocument();
  });
});
