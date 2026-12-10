import { cableId, createMemoryFolder, createProjectFromSample, Plan } from "@wirepath/engine";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import sampleM5 from "../../../engine/test/fixtures/m5/sample-plan.json?raw";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { resetLayout } from "../workbench/layoutStore.ts";
import { BomPage } from "./BomPage.tsx";
import { jointsViewStore } from "./jointsView.ts";

/* The BOM's Joints section (#264): the Totals | Per box | Per Circuit switch and its three views. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
const routed = Plan.parse(JSON.parse(sampleM5));
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  resetLayout();
  routingStore.getState().clearPick();
  jointsViewStore.getState().setView("totals");
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
});

const LIVING_25 = "box:space-2:room-junction:2.5";

/** Five more S3 Socket chains out of the Living box (2.5 mm²), each routed: 7 conductors per role there. */
function withSevenAtLiving(plan: Plan): Plan {
  const ids = [90, 91, 92, 93, 94].map((n) => `device-${n}`);
  const socket = plan.devices.find((d) => d.id === "device-4")!;
  const cables = ids.map((to) => {
    const ends = { circuitId: "circuit-2", kind: "chain-hop" as const, from: LIVING_25, to };
    return { ...ends, id: cableId(ends), type: "nym-j-3x2.5", locked: false };
  });
  const path = [
    { x: 0, y: 0, z: 2400 },
    { x: 1000, y: 0, z: 2400 },
  ];
  return {
    ...plan,
    devices: [...plan.devices, ...ids.map((id) => ({ ...socket, id }))],
    cables: [...plan.cables, ...cables],
    routes: [
      ...plan.routes,
      ...cables.map((c) => ({
        id: `route:test:${c.id}`,
        cableId: c.id,
        legIds: [`leg:test:${c.id}`],
        waypointIds: [],
      })),
    ],
    routeLegs: [
      ...plan.routeLegs,
      ...cables.map((c) => ({
        id: `leg:test:${c.id}`,
        routeId: `route:test:${c.id}`,
        kind: "wall-zone" as const,
        path,
      })),
    ],
  };
}

const section = () => screen.getByRole("region", { name: "Joints" });
const lines = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole("listitem")
    .map((li) => li.getAttribute("aria-label"));

describe("BOM Joints section", () => {
  it("opens on Totals: Wagos by size, the totals cell and the rail count", () => {
    render(<BomPage />);
    const joints = section();
    const views = within(joints).getByRole("group", { name: "Joints view" });
    expect(
      within(views)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Totals", "Per box", "Per Circuit"]);
    expect(within(views).getByRole("button", { name: "Totals" })).toHaveAttribute("aria-pressed", "true");

    // The sample house hand count (#263): 8 Wago-5, 36 Wago-3, 42 Wago-2.
    expect(within(joints).getByRole("row", { name: /Wago 221-415/ })).toHaveTextContent("× 8");
    expect(within(joints).getByRole("row", { name: /Wago 221-413/ })).toHaveTextContent("× 36");
    expect(within(joints).getByRole("row", { name: /Wago 221-412/ })).toHaveTextContent("× 42");

    const totals = screen.getByRole("list", { name: "Totals" });
    expect(within(totals).getByRole("listitem", { name: "Wagos" })).toHaveTextContent("Wagos86");
    const rail = screen.getByRole("navigation", { name: "BOM sections" });
    expect(within(rail).getByRole("link", { name: /Joints/ })).toHaveTextContent("Joints86 Wagos");
  });

  it("Per box: one line per Circuit in each box, boxes named with their Cross-section", async () => {
    render(<BomPage />);
    await userEvent.click(within(section()).getByRole("button", { name: "Per box" }));
    const living = within(section()).getByRole("group", { name: "Living box (1.5 mm²)" });
    expect(lines(living)).toEqual([
      "L2: N 4 → Wago 5 · PE 4 → Wago 5 · L 3 → Wago 3 · Ls 2 → Wago 2",
      "L4: N 3 → Wago 3 · PE 3 → Wago 3 · L 2 → Wago 2 · Ls 2 → Wago 2",
    ]);
    const kitchen = within(section()).getByRole("group", { name: "Kitchen box (1.5 mm²)" });
    expect(lines(kitchen)[0]).toContain("Traveler 1 2 → Wago 2 · Traveler 2 2 → Wago 2");
    // A mid-chain socket's Deep box, and a switch's capped N.
    const deep = within(section()).getAllByRole("group", { name: "Socket · Living" })[0]!;
    expect(deep).toHaveTextContent("Deep box");
    expect(lines(deep)).toEqual(["S3: N 3 → Wago 3 · PE 3 → Wago 3 · L 3 → Wago 3"]);
    expect(lines(within(section()).getAllByRole("group", { name: "Switch · Living" })[0]!)).toEqual([
      "L2: N 1 → Wago 2",
    ]);
  });

  it("Per box shows a jumper past 5; Totals count both Wagos and no jumper", async () => {
    state().commitPlan(withSevenAtLiving(routed));
    render(<BomPage />);
    expect(within(section()).getByRole("table")).not.toHaveTextContent(/jumper/i);
    expect(within(section()).getByRole("row", { name: /Wago 221-415/ })).toHaveTextContent("× 14");
    await userEvent.click(within(section()).getByRole("button", { name: "Per box" }));
    const living = within(section()).getByRole("group", { name: "Living box (2.5 mm²)" });
    expect(lines(living)[0]).toBe(
      "S3: N 7 → Wago 5 + Wago 5, jumper · PE 7 → Wago 5 + Wago 5, jumper · L 7 → Wago 5 + Wago 5, jumper",
    );
  });

  it("Per Circuit: each Circuit in board order with a line per box", async () => {
    render(<BomPage />);
    await userEvent.click(within(section()).getByRole("button", { name: "Per Circuit" }));
    const l1 = within(section()).getByRole("group", { name: "L1" });
    const boxes = lines(l1);
    expect(boxes[0]).toBe(
      "Laundry box: N 4 → Wago 5 · PE 4 → Wago 5 · L 2 → Wago 2 · Ls 3 → Wago 3 · Traveler 1 2 → Wago 2 · Traveler 2 2 → Wago 2",
    );
    expect(boxes[1]).toMatch(/^Kitchen box \(1\.5 mm²\): /);
    const groups = within(section())
      .getAllByRole("group")
      .map((g) => g.getAttribute("aria-label") ?? "")
      .filter((name) => name !== "Joints view");
    expect(groups.slice(0, 3)).toEqual(["L1", "L2", "L3"]);
  });
});
