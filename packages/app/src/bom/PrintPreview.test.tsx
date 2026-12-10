import { bom, createMemoryFolder, createProjectFromSample, Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import fp03 from "../../../engine/test/fixtures/m5/fp03-plan.json?raw";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { sessionStore } from "../session/store.ts";
import { resetLayout } from "../workbench/layoutStore.ts";
import { BomPage } from "./BomPage.tsx";

/* The BOM's Print (#276): an A4 preview of the shopping list, parts, Segments, plans and cut list. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
function open(plan: Plan) {
  resetLayout();
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(plan);
}
beforeEach(() => open(Plan.parse(JSON.parse(sampleM5))));

async function preview() {
  render(<BomPage />);
  await userEvent.click(screen.getByRole("button", { name: "Print" }));
  return screen.getByRole("dialog", { name: "Print preview" });
}
const pageNames = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole("region")
    .map((r) => r.getAttribute("aria-label"));

describe("BOM print preview", () => {
  it("opens from the Print button and closes again", async () => {
    const dialog = await preview();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Print preview" })).not.toBeInTheDocument();
  });

  it("closes with Escape", async () => {
    await preview();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Print preview" })).not.toBeInTheDocument();
  });

  it("page 1 is the shopping list: cable, Conduit and Drill points, each row with a box to tick", async () => {
    const dialog = await preview();
    const first = within(dialog).getAllByRole("region")[0]!;
    expect(first).toHaveAccessibleName("Shopping list");
    const b = bom(Plan.parse(JSON.parse(sampleM5)));
    const rows = within(first).getAllByRole("row", { name: /MBCu/ });
    expect(rows).toHaveLength(b.cable.types.filter((t) => t.name.startsWith("MBCu")).length);
    for (const row of within(first)
      .getAllByRole("row")
      .filter((r) => !r.querySelector("th")))
      expect(row).toHaveTextContent("☐");
    expect(within(first).getAllByRole("row", { name: /^Ø \d+/ })).not.toHaveLength(0);
    for (const d of b.drills.rows) {
      expect(first).toHaveTextContent(d.drillMm === null ? "no Conduit fits" : `Ø ${d.drillMm} drill`);
    }
  });

  it("then lists the parts, the Segments, a plan per Level and the cut list", async () => {
    const dialog = await preview();
    const names = pageNames(dialog);
    expect(names[1]).toBe("Parts");
    expect(names.filter((n) => n?.startsWith("Segments"))).not.toHaveLength(0);
    expect(names.some((n) => n === "Ground floor · attic runs")).toBe(true);
    expect(names.at(-1)).toMatch(/^Cut list/);
    expect(names).not.toContain("Joints per box");
    const segments = within(dialog).getAllByRole("row", { name: /^#\d+ / });
    expect(segments).toHaveLength(bom(Plan.parse(JSON.parse(sampleM5))).segments.segments.length);
  });

  it("the three checkboxes turn the plan, the cut list and Joints per box on and off", async () => {
    const dialog = await preview();
    const has = (re: RegExp) => pageNames(dialog).some((n) => re.test(n ?? ""));
    expect(has(/attic runs/)).toBe(true);
    expect(has(/^Cut list/)).toBe(true);
    expect(has(/^Joints per box/)).toBe(false);

    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Plan with Segment numbers" }));
    expect(has(/attic runs|runs in the rooms/)).toBe(false);
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Cut list (cable pieces)" }));
    expect(has(/^Cut list/)).toBe(false);
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Joints per box" }));
    expect(has(/^Joints per box/)).toBe(true);
    expect(pageNames(dialog)[2]).toBe("Joints per box");

    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Plan with Segment numbers" }));
    expect(has(/attic runs/)).toBe(true);
  });

  it("a two-Level plan prints a plan page per Level with every Segment number", async () => {
    const plan = Plan.parse(JSON.parse(fp03));
    open(plan);
    const dialog = await preview();
    const all = bom(plan).segments.segments;
    for (const level of plan.levels) {
      const mine = all.filter((s) => s.levelId === level.id);
      expect(mine.length).toBeGreaterThan(0);
      const pages = within(dialog)
        .getAllByRole("region")
        .filter((r) => r.getAttribute("aria-label")?.startsWith(`${level.name} · `));
      expect(pages.length).toBeGreaterThan(0);
      const labelled = pages.flatMap((p) =>
        [...p.querySelectorAll("[data-segment-label]")].map((e) =>
          Number(e.getAttribute("data-segment-label")),
        ),
      );
      expect(labelled.sort((a, b) => a - b)).toEqual(mine.map((s) => s.number).sort((a, b) => a - b));
    }
  });
});
