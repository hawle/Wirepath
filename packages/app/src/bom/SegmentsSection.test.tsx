import { createMemoryFolder, createProjectFromSample, Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { layoutStore, resetLayout, useLayout } from "../workbench/layoutStore.ts";
import { BackToBom } from "./BackToBom.tsx";
import { BomPage } from "./BomPage.tsx";
import { bomUiStore, resetBomUi } from "./bomUiStore.ts";

/* The BOM's Conduit and Segments sections (#265): a Segment row's calculation, Show on plan, Back to BOM. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
const routed = Plan.parse(JSON.parse(sampleM5));

// jsdom keeps no scroll place; give elements one so Back to BOM can be seen returning to it.
const scrollTop = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
const scrolled = new WeakMap<Element, number>();
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  Object.defineProperty(Element.prototype, "scrollTop", {
    configurable: true,
    get(this: Element) {
      return scrolled.get(this) ?? 0;
    },
    set(this: Element, v: number) {
      scrolled.set(this, v);
    },
  });
});
afterAll(() => {
  if (scrollTop !== undefined) Object.defineProperty(Element.prototype, "scrollTop", scrollTop);
});

const FEEDER = "cable:circuit-1:feeder:device-1:box%3Aspace-2%3Aroom-junction%3A1.5:1";
const HUB =
  "cable:circuit-1:hub-link:box%3Aspace-2%3Aroom-junction%3A1.5:box%3Aspace-4%3Aroom-junction%3A1.5:1";

type P = { x: number; y: number; z: number };
const at = (x: number, y: number): P => ({ x, y, z: 2950 });

/** The sample with only the L1 Feeder and Hub link routed: 2 m of attic together above Living, then 2 m of Feeder alone. */
function twoCables(): Plan {
  const legs: Record<string, P[]> = {
    [FEEDER]: [at(-5000, -5000), at(-1000, -5000)],
    [HUB]: [at(-5000, -5000), at(-3000, -5000), at(-3000, -4000)],
  };
  const routes = routed.routes.filter((r) => legs[r.cableId] !== undefined);
  return {
    ...routed,
    routes: routes.map((r) => ({ ...r, legIds: [`leg:test:${r.cableId}`] })),
    routeLegs: routes.map((r) => ({
      id: `leg:test:${r.cableId}`,
      routeId: r.id,
      kind: "attic" as const,
      path: legs[r.cableId]!,
    })),
  };
}

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  resetBomUi();
  routingStore.getState().clearPick();
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(twoCables());
});

/** The Workbench's switch between the BOM tab and the Plan tab, with the pill. */
function Tabs() {
  const tab = useLayout((s) => s.tab);
  return (
    <>
      {tab === "bom" ? <BomPage /> : <div data-testid="plan-tab" />}
      <BackToBom />
    </>
  );
}

describe("BOM: Conduit and Segments", () => {
  it("lists Conduit per diameter with waste, sticks and Segments, and the totals gain Conduit and Segments", () => {
    render(<BomPage />);
    const conduit = screen.getByRole("region", { name: "Conduit" });
    // 2 × 3×1.5 over 2 m in MÜ I 32, one 3×1.5 over 2 + 1 m in MÜ I 16: + 10 % waste, whole metres.
    expect(within(conduit).getByRole("row", { name: "MÜ I 16" })).toHaveTextContent(
      "Ø 16MÜ I4 m2 sticks of 3 m2",
    );
    expect(within(conduit).getByRole("row", { name: "MÜ I 32" })).toHaveTextContent(
      "Ø 32MÜ I3 m1 × 3 m stick1",
    );
    const totals = screen.getByRole("list", { name: "Totals" });
    expect(within(totals).getByRole("listitem", { name: "Conduit" })).toHaveTextContent("Conduit7 m");
    expect(within(totals).getByRole("listitem", { name: "Segments" })).toHaveTextContent("Segments3");
  });

  it("opens a Segment row to show its calculation and cables", async () => {
    render(<BomPage />);
    const segments = screen.getByRole("table", { name: "Segments" });
    const rows = within(segments).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      "#1Attic above LivingAttic run2.0 m2 × 3×1.5Ø 32 MÜ I19 %",
      "#2Attic above LivingAttic run2.0 m1 × 3×1.5Ø 16 MÜ I43 %",
      "#3Attic above LivingAttic run1.0 m1 × 3×1.5Ø 16 MÜ I43 %",
    ]);
    await userEvent.click(within(segments).getByRole("button", { name: "Segment #1" }));
    expect(within(segments).getByText(/^Attic run · 2\.0 m/)).toHaveTextContent(
      "Attic run · 2.0 m · 2 × 3×1.5 · 113 mm² · Ø 32 MÜ I (inner Ø 27.8): 19 % of 607 mm² (limit 31 %)",
    );
    expect(
      within(segments)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      // Living and Bathroom each hold two Room junction boxes, so the ends name their Cross-section.
      "L2Main board → Living box (1.5 mm²)",
      "L2Living box (1.5 mm²) → Bathroom box (1.5 mm²)",
    ]);
  });

  it("lists the Segments each cable piece runs through", async () => {
    render(<BomPage />);
    const cable = screen.getByRole("region", { name: "Cable" });
    await userEvent.click(within(cable).getByRole("button", { name: "MBCu (NYM-J) 3×1.5" }));
    const pieces = within(cable).getByRole("table", { name: "MBCu (NYM-J) 3×1.5 pieces" });
    expect(within(pieces).getByLabelText("Segments #1 #2")).toBeInTheDocument();
    expect(within(pieces).getByLabelText("Segments #1 #3")).toBeInTheDocument();
  });

  it("Show on plan picks the run on the Plan tab, and Back to BOM returns to the same place", async () => {
    layoutStore.getState().setTab("bom");
    render(<Tabs />);
    const scroller = document.querySelector("[data-bom-scroll]")!;
    scroller.scrollTop = 640;
    const segments = screen.getByRole("table", { name: "Segments" });
    await userEvent.click(within(segments).getByRole("button", { name: "Segment #1" }));
    await userEvent.click(within(segments).getByRole("button", { name: "Show on plan (2D + 3D)" }));

    // The Plan tab, in the attic, with the run picked: its two cables lit.
    expect(layoutStore.getState().tab).toBe("plan");
    expect(state().mode).toBe("attic");
    expect(routingStore.getState().routesOn).toBe(true);
    const picked = routingStore.getState().picked;
    expect(picked).toMatchObject({ kind: "run", cableIds: [FEEDER, HUB] });
    if (picked?.kind !== "run") throw new Error("not a run");
    expect([picked.a.x, picked.b.x].sort()).toEqual([-3000, -5000]);
    const pill = screen.getByRole("status");
    expect(pill).toHaveTextContent("#1Attic above Living2.0 m");

    await userEvent.click(within(pill).getByRole("button", { name: "Back to BOM" }));
    expect(layoutStore.getState().tab).toBe("bom");
    expect(document.querySelector("[data-bom-scroll]")!.scrollTop).toBe(640);
    // The row is still open, and the pill is gone.
    expect(screen.getByText(/^Attic run · 2\.0 m · 2 × 3×1\.5/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("× on the pill stays on the plan and clears the pick", async () => {
    layoutStore.getState().setTab("bom");
    render(<Tabs />);
    const segments = screen.getByRole("table", { name: "Segments" });
    await userEvent.click(within(segments).getByRole("button", { name: "Segment #2" }));
    await userEvent.click(within(segments).getByRole("button", { name: "Show on plan (2D + 3D)" }));
    await userEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Close" }));
    expect(layoutStore.getState().tab).toBe("plan");
    expect(routingStore.getState().picked).toBeNull();
    expect(bomUiStore.getState().shown).toBeNull();
  });
});
