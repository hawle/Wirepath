import { applyEdit, bom, createMemoryFolder, createProjectFromSample, Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { BomPage } from "./BomPage.tsx";

/* The BOM tab (#261): title, totals, contents rail, the Cable section and the no-route banner. */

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
  // The finished sample house, every cable routed (as a plan file holds it).
  state().commitPlan(routed);
});

const FEEDER = "cable:circuit-1:feeder:device-1:box%3Aspace-2%3Aroom-junction%3A1.5:1";
const HOP = "cable:circuit-2:chain-hop:device-5:device-4:1";

/** The plan with these cables' routes removed. */
function unroute(plan: Plan, ...cableIds: string[]): Plan {
  const routes = plan.routes.filter((r) => cableIds.includes(r.cableId));
  const legIds = new Set(routes.flatMap((r) => r.legIds));
  return {
    ...plan,
    routes: plan.routes.filter((r) => !routes.includes(r)),
    routeLegs: plan.routeLegs.filter((l) => !legIds.has(l.id)),
  };
}

describe("BOM page", () => {
  it("has a title, the cable count, a totals row and a contents rail with counts", () => {
    render(<BomPage />);
    const totalM = bom(routed).cable.totalM;
    expect(screen.getByRole("heading", { level: 1, name: "Bill of materials" })).toBeInTheDocument();
    expect(screen.getByText(/^From the current routes: 48 cables\./)).toBeInTheDocument();

    const totals = screen.getByRole("list", { name: "Totals" });
    expect(within(totals).getByRole("listitem", { name: "Cable" })).toHaveTextContent(`Cable${totalM} m`);

    const rail = screen.getByRole("navigation", { name: "BOM sections" });
    const link = within(rail).getByRole("link", { name: /Cable/ });
    expect(link).toHaveTextContent(`Cable${totalM} m`);
    expect(link).toHaveAttribute("href", "#bom-cable");
    expect(screen.getByRole("region", { name: "Cable" })).toHaveAttribute("id", "bom-cable");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("has exactly the spec's totals: Cable, Conduit, Boxes, Wagos, Drill points, Segments", () => {
    render(<BomPage />);
    const totals = screen.getByRole("list", { name: "Totals" });
    expect(
      within(totals)
        .getAllByRole("listitem")
        .map((li) => li.getAttribute("aria-label")),
    ).toEqual(["Cable", "Conduit", "Boxes", "Wagos", "Drill points", "Segments"]);
  });

  it("lists the sections in the spec's order on the page and in the contents rail", () => {
    render(<BomPage />);
    const order = [
      "Cable",
      "Conduit",
      "Boxes and devices",
      "Joints",
      "Protection",
      "Drill points",
      "Segments",
    ];
    const rail = screen.getByRole("navigation", { name: "BOM sections" });
    const links = within(rail)
      .getAllByRole("link")
      .map((a) => a.firstChild?.textContent);
    expect(links).toEqual(order);
    const regions = order.map((name) => screen.getByRole("region", { name }));
    for (let i = 1; i < regions.length; i++)
      expect(
        regions[i - 1]!.compareDocumentPosition(regions[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
  });

  it("lists one row per cable type with pieces, metres and the buy hint on a lighter line", () => {
    render(<BomPage />);
    const section = screen.getByRole("region", { name: "Cable" });
    const rows = within(section).getAllByRole("row", { name: /MBCu/ });
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
      "MBCu (NYM-J) 3×1.5",
      "MBCu (NYM-J) 5×1.5",
      "MBCu (NYM-J) 7×1.5",
      "MBCu (NYM-J) 3×2.5",
      "MBCu (NYM-J) 5×2.5",
      "MBCu (NYM-J) 3×4",
    ]);
    const type = bom(routed).cable.types[0]!;
    const row = rows[0]!;
    expect(row).toHaveTextContent("15");
    expect(row).toHaveTextContent(`${type.metres} m`);
    const hint =
      type.rings === 0
        ? `${type.cutM} m cut`
        : `${type.rings} × ${type.soldLengthM} m ring${type.cutM > 0 ? ` + ${type.cutM} m cut` : ""}`;
    expect(within(row).getByText(hint)).toHaveClass("text-muted-foreground");
  });

  it("opens a type to list its pieces: Circuit, from → to, route + slack + waste and length", async () => {
    render(<BomPage />);
    const section = screen.getByRole("region", { name: "Cable" });
    expect(
      within(section).queryByRole("table", { name: "MBCu (NYM-J) 3×1.5 pieces" }),
    ).not.toBeInTheDocument();
    await userEvent.click(within(section).getByRole("button", { name: "MBCu (NYM-J) 3×1.5" }));
    const pieces = within(section).getByRole("table", { name: "MBCu (NYM-J) 3×1.5 pieces" });
    const piece = bom(routed).cable.pieces.find((p) => p.cableId === FEEDER)!;
    const feeder = within(pieces).getByRole("row", { name: /^L2 Main board → Living box/ });
    const m = (mm: number) => (mm / 1000).toFixed(1);
    expect(feeder).toHaveTextContent(`${m(piece.routedMm)} + 1.2 + ${m(piece.wasteMm)}`);
    expect(feeder).toHaveTextContent(`${m(piece.lengthMm)} m`);
    expect(within(pieces).getAllByRole("row")).toHaveLength(1 + 15);
  });

  it("leaves unrouted cables out and lists them in a banner, each with Show on plan", async () => {
    state().commitPlan(unroute(routed, FEEDER, HOP));
    render(<BomPage />);
    expect(screen.getByText(/^From the current routes: 48 cables, 2 not routed\./)).toBeInTheDocument();
    const banner = screen.getByRole("note");
    expect(banner).toHaveTextContent("2 cables have no route and are not counted");
    const items = within(banner).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringMatching(/^L2.*Main board → Living box.*Show on plan$/),
      expect.stringMatching(/^S3.*→.*Show on plan$/),
    ]);
    expect(screen.getByRole("listitem", { name: "Cable" })).toHaveTextContent(
      `${bom(state().plan!).cable.totalM} m`,
    );

    // The Feeder ends at a Room junction box: the Plan tab, with the box picked.
    layoutStore.getState().setTab("bom");
    await userEvent.click(within(items[0]!).getByRole("button", { name: "Show on plan" }));
    expect(layoutStore.getState().tab).toBe("plan");
    expect(routingStore.getState().picked).toEqual({ kind: "box", id: "box:space-2:room-junction:1.5" });

    // The chain hop runs device to device: the Plan tab, with its device selected.
    layoutStore.getState().setTab("bom");
    await userEvent.click(within(items[1]!).getByRole("button", { name: "Show on plan" }));
    expect(layoutStore.getState().tab).toBe("plan");
    expect(state().selection).toEqual([{ kind: "device", id: "device-4" }]);
  });

  it("shows only the banner, and no Cable rows, before anything routes", () => {
    state().commitPlan(unroute(routed, ...routed.cables.map((c) => c.id)));
    render(<BomPage />);
    expect(screen.getByRole("note")).toHaveTextContent("48 cables have no route and are not counted");
    expect(screen.getByRole("listitem", { name: "Cable" })).toHaveTextContent("0 m");
    expect(
      within(screen.getByRole("region", { name: "Cable" })).queryAllByRole("row", { name: /MBCu/ }),
    ).toEqual([]);
  });
});

describe("BOM page: Conductors and Single cores", () => {
  const SWITCH = "cable:circuit-1:switch-cable:box%3Aspace-2%3Aroom-junction%3A1.5:device-3:1";
  const singleCores = () =>
    [FEEDER, SWITCH].reduce(
      (plan, cableId) => applyEdit(plan, { type: "setSingleCores", cableId, on: true }),
      routed,
    );

  it("lists each piece's Conductors with their colours", async () => {
    render(<BomPage />);
    const section = screen.getByRole("region", { name: "Cable" });
    await userEvent.click(within(section).getByRole("button", { name: "MBCu (NYM-J) 3×1.5" }));
    const pieces = within(section).getByRole("table", { name: "MBCu (NYM-J) 3×1.5 pieces" });
    const feeder = within(pieces).getByRole("row", { name: /^L2 Main board → Living box/ });
    expect(within(feeder).getByRole("img", { name: "L brown, N blue, PE green-yellow" })).toBeInTheDocument();
  });

  it("gives Single cores a row per Cross-section and colour, like MCu 1.5 blue", async () => {
    state().commitPlan(singleCores());
    render(<BomPage />);
    const section = screen.getByRole("region", { name: "Cable" });
    const single = bom(state().plan!).cable.types.filter((t) => t.kind === "single-core");
    expect(single.map((t) => t.name)).toEqual([
      "MCu 1.5 brown",
      "MCu 1.5 blue",
      "MCu 1.5 green-yellow",
      "MCu 1.5 black",
    ]);
    const blue = within(section).getByRole("row", { name: "MCu 1.5 blue" });
    expect(blue).toHaveTextContent(`${single[1]!.metres} m`);
    // Opening a colour lists the pieces that have a wire of it.
    await userEvent.click(within(section).getByRole("button", { name: "MCu 1.5 black" }));
    const pieces = within(section).getByRole("table", { name: "MCu 1.5 black pieces" });
    expect(within(pieces).getAllByRole("row")).toHaveLength(1 + 1);
  });
});
