import {
  applyEdit,
  createMemoryFolder,
  createProjectFromSample,
  derive,
  type Plan,
  type Project,
  type Warning,
} from "@wirepath/engine";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { projectSettingsStore } from "../settings/projectSettingsStore.ts";
import { withoutRuleWarnings } from "../test/ruleChecks.ts";
import { deviceOptions } from "../tools/device/state.ts";
import { StatusBar } from "../workbench/StatusBar.tsx";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { warningEntries } from "./entries.ts";
import { committedPlan } from "./useWarnings.ts";
import { WarningsButton, WarningsButtonFor } from "./WarningsButton.tsx";
import { WarningsDrawer } from "./WarningsDrawer.tsx";
import { WarningsList } from "./WarningsList.tsx";

let sample: Project;
/**
 * The sample house with a switch for each light it leaves unswitched, IP44 in its wet rooms and a
 * 32 A main fuse: a Plan that breaks no rule.
 */
let clean: Plan;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  const unswitched = derive(sample.plan)
    .warnings.filter((w) => w.ruleId === "light-not-switched")
    .map((w) => w.objectIds[0]!);
  clean = withoutRuleWarnings(
    unswitched.reduce((plan, lightId) => applyEdit(plan, { type: "addSwitch", lightId }), sample.plan),
  );
});

const state = () => sessionStore.getState();
const withoutBoard = (plan: Plan): Plan => ({
  ...plan,
  devices: plan.devices.filter(
    (d) => plan.catalog.deviceTypes.find((t) => t.id === d.type)?.kind !== "board",
  ),
});
const warn = (ruleId: string, severity: Warning["severity"], objectIds: string[] = []): Warning => ({
  ruleId,
  severity,
  objectIds,
  message: `English text of ${ruleId}`,
});
const entriesFor = (...warnings: Warning[]) => warningEntries(state().plan!, warnings, {});

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(clean);
  resetLayout();
});

function Shell() {
  return (
    <>
      <WarningsButton />
      <WarningsDrawer />
    </>
  );
}

describe("Warnings (n) in the top bar", () => {
  it("counts every Warning and is neutral when there is none", () => {
    render(<Shell />);
    const button = screen.getByRole("button", { name: "Warnings (0)" });
    expect(button).toHaveAttribute("data-tone", "none");
  });

  it("is amber for a warning and red for a Safety Warning", () => {
    const { rerender } = render(
      <WarningsButtonFor entries={entriesFor(warn("a", "info"), warn("b", "warning"))} />,
    );
    expect(screen.getByRole("button", { name: "Warnings (2)" })).toHaveAttribute("data-tone", "warning");
    rerender(<WarningsButtonFor entries={entriesFor(warn("b", "warning"), warn("c", "error"))} />);
    expect(screen.getByRole("button", { name: "Warnings (2)" })).toHaveAttribute("data-tone", "safety");
  });

  it("counts a Plan's Warnings and opens the list; a second click closes it", async () => {
    act(() => state().commitPlan(withoutBoard(clean)));
    render(<Shell />);
    await userEvent.click(screen.getByRole("button", { name: "Warnings (1)" }));
    expect(layoutStore.getState().warningsOpen).toBe(true);
    const list = await screen.findByRole("dialog", { name: /^Warnings/ });
    expect(within(list).getByRole("button", { name: /No main board/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Warnings (1)" }));
    expect(layoutStore.getState().warningsOpen).toBe(false);
  });

  it("keeps the count of the committed Plan while a gesture is open, and updates when it ends", () => {
    render(<Shell />);
    act(() => {
      state().beginGesture();
      state().previewPlan(withoutBoard(clean));
    });
    expect(committedPlan(state())).toBe(clean);
    expect(screen.getByRole("button", { name: "Warnings (0)" })).toBeInTheDocument();
    act(() => state().endGesture());
    expect(screen.getByRole("button", { name: "Warnings (1)" })).toBeInTheDocument();
  });

  it("shares the right edge with the Inspector: opening one closes the other", () => {
    layoutStore.getState().setInspectorOpen(true);
    layoutStore.getState().setWarningsOpen(true);
    expect(layoutStore.getState().inspectorOpen).toBe(false);
    layoutStore.getState().setInspectorOpen(true);
    expect(layoutStore.getState().warningsOpen).toBe(false);
  });
});

describe("the status bar", () => {
  it("shows no Warnings count or list", () => {
    act(() => state().commitPlan(withoutBoard(clean)));
    render(<StatusBar />);
    expect(screen.queryByRole("button", { name: /warning|note/i })).toBeNull();
    expect(screen.queryByText(/warning/i)).toBeNull();
  });
});

describe("Unverified Warnings (#274)", () => {
  it("carry a dashed Unverified tag, and the list shows a Confirm rules banner that opens Rules", async () => {
    projectSettingsStore.getState().close();
    render(<WarningsList entries={entriesFor(warn("a", "warning"))} />);
    expect(screen.queryByText("Unverified")).toBeNull();

    // The sample as drawn: its IP Warnings are Unverified until the rule is confirmed.
    act(() => state().commitPlan(sample.plan));
    act(() => layoutStore.getState().setWarningsOpen(true));
    render(<WarningsDrawer />);
    const drawer = await screen.findByRole("dialog", { name: /^Warnings/ });
    expect(within(drawer).getAllByText("Unverified").length).toBeGreaterThan(0);
    await userEvent.click(within(drawer).getByRole("button", { name: "Confirm rules" }));
    expect(projectSettingsStore.getState()).toMatchObject({ open: true, section: "rules" });
    expect(layoutStore.getState().warningsOpen).toBe(false);
  });

  it("lose the tag and the banner once their rule is confirmed", async () => {
    act(() =>
      state().commitPlan(
        withoutRuleWarnings({
          ...sample.plan,
          ruleSet: { ...sample.plan.ruleSet, confirmed: ["ip-rating-by-room-type"] },
        }),
      ),
    );
    const ip = derive(sample.plan).warnings.find((w) => w.ruleId === "ip-rating-by-room-type")!;
    const confirmed = { ...ip, unverified: undefined };
    render(<WarningsList entries={entriesFor(confirmed)} />);
    expect(screen.queryByText("Unverified")).toBeNull();
    act(() => layoutStore.getState().setWarningsOpen(true));
    render(<WarningsDrawer />);
    await screen.findByRole("dialog", { name: /^Warnings/ });
    expect(screen.queryByRole("button", { name: "Confirm rules" })).toBeNull();
  });
});

describe("the Warnings list", () => {
  it("lists Safety Warnings first, then warnings, then notes, one group per kind", () => {
    act(() => state().commitPlan(withoutBoard(clean)));
    render(
      <WarningsList
        entries={entriesFor(
          warn("n", "info"),
          warn("w", "warning", ["device-1"]),
          warn("s", "error", ["device-1"]),
          warn("w", "warning", ["device-2"]),
        )}
      />,
    );
    const groups = screen.getAllByRole("region").map((g) => g.getAttribute("aria-label"));
    expect(groups).toEqual(["English text of s", "English text of w", "English text of n"]);
    const safety = screen.getByRole("region", { name: "English text of s" });
    expect(safety).toHaveTextContent("Safety");
    expect(
      within(screen.getByRole("region", { name: "English text of w" })).getAllByRole("listitem"),
    ).toHaveLength(2);
  });

  it("says so when there is nothing to fix", () => {
    render(<WarningsList entries={[]} />);
    expect(screen.getByText("No warnings. The plan breaks no rule.")).toBeInTheDocument();
  });

  it("a row selects its objects, switches to the Plan tab and closes the list", async () => {
    act(() => {
      layoutStore.getState().setTab("circuits");
      layoutStore.getState().setWarningsOpen(true);
    });
    render(<WarningsList entries={entriesFor(warn("x", "warning", ["device-1"]))} />);
    await userEvent.click(screen.getByRole("button", { name: /English text of x/ }));
    expect(layoutStore.getState().tab).toBe("plan");
    expect(layoutStore.getState().warningsOpen).toBe(false);
    expect(state().selection).toEqual([{ kind: "device", id: "device-1" }]);
  });

  it("a Circuit Warning's row goes to the Circuits page with that Circuit picked", async () => {
    const circuit = state().plan!.circuits[0]!;
    render(
      <WarningsList
        entries={warningEntries(state().plan!, [warn("locked-order-over-limit", "warning", [circuit.id])])}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Locked order is over its limit|over its limit/ }),
    );
    expect(layoutStore.getState().tab).toBe("circuits");
    expect(layoutStore.getState().circuitPick).toBe(circuit.id);
  });

  it("a row for the missing main board arms the Device tool with the board type", async () => {
    deviceOptions.getState().setType("socket");
    act(() => state().commitPlan(withoutBoard(clean)));
    render(<Shell />);
    await userEvent.click(screen.getByRole("button", { name: "Warnings (1)" }));
    await userEvent.click(await screen.findByRole("button", { name: /No main board/ }));
    expect(state().tool).toBe("device");
    expect(deviceOptions.getState().typeId).toBe("board");
  });

  it("a fix applies as one Plan edit, one undo step, and the Warning goes", async () => {
    // A Waypoint whose cable is gone: its Warning offers "Delete Waypoint".
    const cable = state().plan!.cables[0]!;
    const withPin = applyEdit(clean, {
      type: "addWaypoints",
      cableIds: [cable.id],
      position: { x: 5000, y: 5000, z: 2800 },
    });
    const orphan: Plan = {
      ...withPin,
      waypoints: withPin.waypoints.map((w) => ({ ...w, cableId: "cable-gone" })),
    };
    act(() => state().commitPlan(orphan));
    render(<Shell />);
    await userEvent.click(screen.getByRole("button", { name: "Warnings (1)" }));
    const list = await screen.findByRole("dialog", { name: /^Warnings/ });
    await userEvent.click(within(list).getByRole("button", { name: "Delete Waypoint" }));
    expect(state().plan!.waypoints).toEqual([]);
    expect(screen.getByRole("button", { name: "Warnings (0)" })).toBeInTheDocument();
    // One undo brings the Waypoint, and so the Warning, back.
    act(() => state().undo());
    expect(state().plan).toBe(orphan);
    expect(screen.getByRole("button", { name: "Warnings (1)" })).toBeInTheDocument();
  });
});
