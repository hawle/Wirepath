import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  type Plan,
  type Project,
  type RoutingResult,
} from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";
import { planToScreen } from "../view/matrix.ts";
import { InspectorDrawer } from "../workbench/InspectorDrawer.tsx";
import { resetLayout } from "../workbench/layoutStore.ts";
import { dismissPinToast, pinDragStore, setUnlockedSource } from "./pinDrag.ts";
import type { UnlockedJob } from "./protocol.ts";
import { unlockedPaths } from "./unlocked.ts";
import { runHandles } from "./pins.ts";
import { PinToast } from "./PinToast.tsx";
import { routeLines } from "./routeLines.ts";
import { routingStore } from "./routingStore.ts";

let sample: Project;
let routed: Plan;
let result: RoutingResult;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(
        private callback: (entries: { contentRect: { width: number; height: number } }[]) => void,
      ) {}
      observe() {
        this.callback([{ contentRect: { width: 1000, height: 800 } }]);
      }
      disconnect() {}
    },
  );
}, 20_000);

const state = () => sessionStore.getState();
const routing = () => routingStore.getState();
const VIEW = { scale: 0.1, x: 1200, y: 900 };
const PLANE = 2950;

function open(plan: Plan) {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(plan);
  routingStore.setState({ routesOn: true, result, resultPlan: plan, running: false, hiddenCircuits: [] });
  routing().clearPick();
  sessionStore.setState({ view: VIEW, needsFit: false });
}

beforeEach(() => {
  resetLayout();
  dismissPinToast();
  pinDragStore.setState({ drag: null });
  open(routed);
});

function Editor() {
  useGlobalKeys();
  return (
    <>
      <PlanCanvas />
      <InspectorDrawer />
      <PinToast />
    </>
  );
}

type Pt = { x: number; y: number };
const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (p: Pt) => planToScreen(VIEW, p);
function down(p: Pt, alt = false) {
  const s = at(p);
  fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, clientX: s.x, clientY: s.y, altKey: alt });
}
function moveTo(p: Pt) {
  const s = at(p);
  fireEvent.pointerMove(canvas(), { button: 0, buttons: 1, pointerId: 1, clientX: s.x, clientY: s.y });
}
function up(p: Pt) {
  const s = at(p);
  fireEvent.pointerUp(canvas(), { button: 0, pointerId: 1, clientX: s.x, clientY: s.y });
}
const click = (p: Pt) => {
  down(p);
  up(p);
};

/** The longest attic stretch on the ground floor with at least two cables: its middle and its cables. */
function sharedAtticStretch() {
  const lines = routeLines(routed, "level-1").filter((l) => l.kind === "attic" && l.count >= 2);
  const length = (l: (typeof lines)[number]) => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
  const line = lines.reduce((best, l) => (length(l) > length(best) ? l : best));
  const mid = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 };
  const cableIds = lines.filter((l) => l.stretch === line.stretch).map((l) => l.cableId);
  const across =
    Math.abs(line.b.x - line.a.x) > Math.abs(line.b.y - line.a.y) ? { x: 0, y: 1 } : { x: 1, y: 0 };
  return { mid, cableIds, across };
}

/** Waypoints the Plan has. */
const waypoints = () => state().plan!.waypoints;

describe("drag and pin in 2D", () => {
  it("drags the picked run's handle: every cable gets a Waypoint, picked after release, with Undo in a toast", () => {
    const { container } = render(<Editor />);
    const { mid, cableIds, across } = sharedAtticStretch();
    act(() => click(mid));
    const handle = runHandles(state().plan!, routing().picked, null, [])[0]!;
    expect(container.querySelector("[data-run-handle]")?.getAttribute("data-run-handle")).toBe(
      handle.cableIds.join(" "),
    );
    expect([...handle.cableIds].sort()).toEqual([...cableIds].sort());

    const target = { x: handle.at.x + across.x * 600, y: handle.at.y + across.y * 600 };
    act(() => down(handle.at));
    act(() => moveTo(target));
    expect(screen.getByText(`${cableIds.length} cables · release to lock`)).toBeInTheDocument();
    expect(container.querySelectorAll("[data-pin-band] path")).toHaveLength(cableIds.length);
    act(() => up(target));

    const snapped = { x: Math.round(target.x / 100) * 100, y: Math.round(target.y / 100) * 100, z: PLANE };
    expect(waypoints()).toHaveLength(cableIds.length);
    expect(waypoints().every((w) => w.position.x === snapped.x && w.position.y === snapped.y)).toBe(true);
    expect([...waypoints().map((w) => w.cableId)].sort()).toEqual([...cableIds].sort());
    const picked = routing().picked;
    expect(picked?.kind === "waypoint" && picked.ids).toEqual(waypoints().map((w) => w.id));
    expect(screen.getByRole("heading", { name: "Waypoint" })).toBeInTheDocument();

    const toast = screen
      .getByText(`Locked ${cableIds.length} cables`)
      .closest("[role=status]") as HTMLElement;
    act(() => fireEvent.click(within(toast).getByRole("button", { name: /Undo/ })));
    expect(waypoints()).toEqual([]);
  });

  it("Alt+drag on a run moves only the cable under the pointer", () => {
    render(<Editor />);
    const { mid, cableIds, across } = sharedAtticStretch();
    const target = { x: mid.x + across.x * 800, y: mid.y + across.y * 800 };
    act(() => down(mid, true));
    act(() => moveTo(target));
    expect(screen.getByText("1 cable · release to lock")).toBeInTheDocument();
    act(() => up(target));
    expect(waypoints()).toHaveLength(1);
    expect(cableIds).toContain(waypoints()[0]!.cableId);
    expect(screen.getByText("Locked 1 cable")).toBeInTheDocument();
  });

  it("puts handles on the isolated cable's runs only", () => {
    const { container } = render(<Editor />);
    const { mid, cableIds } = sharedAtticStretch();
    act(() => click(mid));
    act(() => routing().toggleIsolatedCable(cableIds[0]!));
    const handles = [...container.querySelectorAll("[data-run-handle]")];
    expect(handles.length).toBeGreaterThan(0);
    expect(handles.every((h) => h.getAttribute("data-run-handle") === cableIds[0])).toBe(true);
  });

  it("names the Keep-out area while dragging into it, and draws a Waypoint there red", () => {
    const { container } = render(<Editor />);
    const { mid } = sharedAtticStretch();
    act(() => click(mid));
    const handle = runHandles(state().plan!, routing().picked, null, [])[0]!;
    const keepOut = { x: 1300, y: -5900 };
    act(() => down(handle.at));
    act(() => moveTo(keepOut));
    expect(screen.getByText("In a Keep-out area: Route through keep-out")).toBeInTheDocument();
    act(() => up(keepOut));
    expect(container.querySelector("[data-waypoint][data-keep-out]")).not.toBeNull();
    // The re-route arrives with the Warning: the picked Waypoint shows it, with its fix.
    const plan = state().plan!;
    const next = route(
      buildRoutingInput(plan),
      plan,
      plan.waypoints.map((w) => w.cableId),
    );
    act(() => routingStore.setState({ result: next, resultPlan: plan }));
    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Route through keep-out")).toBeInTheDocument();
    act(() => fireEvent.click(within(alert).getByRole("button", { name: "Delete Waypoint" })));
    expect(waypoints()).toEqual([]);
  });

  it("Esc drops the drag and changes nothing", () => {
    render(<Editor />);
    const { mid, across } = sharedAtticStretch();
    act(() => down(mid, true));
    act(() => moveTo({ x: mid.x + across.x * 800, y: mid.y + across.y * 800 }));
    act(() => fireEvent.keyDown(document, { key: "Escape" }));
    expect(pinDragStore.getState().drag).toBeNull();
    expect(waypoints()).toEqual([]);
  });
});

describe("removing a Waypoint in 2D", () => {
  /** One cable locked 1 m off its attic run, routed through the pin; and a point on its old run. */
  let locked: Plan;
  let spot: Pt;
  let onOldRoute: Pt;
  let cableId: string;
  beforeAll(() => {
    const { mid, cableIds, across } = sharedAtticStretch();
    cableId = cableIds[0]!;
    onOldRoute = { x: Math.round(mid.x / 100) * 100, y: Math.round(mid.y / 100) * 100 };
    spot = { x: onOldRoute.x + across.x * 1000, y: onOldRoute.y + across.y * 1000 };
    const plan = applyEdit(routed, {
      type: "addWaypoints",
      cableIds: [cableId],
      position: { ...spot, z: PLANE },
    });
    const again = route(buildRoutingInput(plan), plan, [cableId]);
    locked = applyEdit(plan, { type: "setRoutes", routes: again.routes, routeLegs: again.routeLegs });
  });
  beforeEach(() => open(locked));

  it("picks a Waypoint on click, and Delete removes it", () => {
    render(<Editor />);
    act(() => click(spot));
    expect(routing().picked).toEqual({ kind: "waypoint", id: "waypoint-1", ids: ["waypoint-1"] });
    act(() => fireEvent.keyDown(document, { key: "Delete" }));
    expect(waypoints()).toEqual([]);
    expect(routing().picked).toBeNull();
    expect(screen.getByText("Removed the Waypoint")).toBeInTheDocument();
  });

  it("removes it with Remove Waypoint in the Inspector", () => {
    render(<Editor />);
    act(() => click(spot));
    act(() => fireEvent.click(screen.getByRole("button", { name: "Remove Waypoint" })));
    expect(waypoints()).toEqual([]);
  });

  it("shows a pin badge on the cable row, and Remove all clears the cable's Waypoints", () => {
    render(<Editor />);
    act(() => click(spot));
    const row = document.querySelector(`[data-cable-row="${cableId}"]`)!.closest("li")!;
    expect(row.querySelector(`[data-pin-badge="1"]`)).not.toBeNull();
    expect(within(row).getByText("1 Waypoint")).toBeInTheDocument();
    act(() => fireEvent.click(within(row).getByRole("button", { name: "Remove all" })));
    expect(waypoints().filter((w) => w.cableId === cableId)).toEqual([]);
  });

  it("removes it when dragged back onto its route without it, once the Worker has answered", async () => {
    // A stand-in for the routing Worker that answers when the test says.
    const asked: { job: UnlockedJob; answer: (paths: ReturnType<typeof unlockedPaths>) => void }[] = [];
    setUnlockedSource((job) => new Promise((answer) => asked.push({ job, answer })));
    try {
      render(<Editor />);
      act(() => down(spot));
      expect(asked.map((a) => a.job.cableIds)).toEqual([[cableId]]);
      expect(asked[0]!.job.input.cables.find((c) => c.id === cableId)!.waypoints).toEqual([]);
      act(() => moveTo(onOldRoute));
      // No answer yet: a drop here would move it.
      expect(screen.getByText("1 cable · release to lock")).toBeInTheDocument();
      await act(async () => asked[0]!.answer(unlockedPaths(asked[0]!.job)));
      expect(screen.getByText("Release to remove the Waypoint")).toBeInTheDocument();
      act(() => up(onOldRoute));
      expect(waypoints()).toEqual([]);
    } finally {
      setUnlockedSource(null);
    }
  });

  it("ignores an answer that arrives after its drag ended", async () => {
    const answers: (() => void)[] = [];
    setUnlockedSource((job) => new Promise((answer) => answers.push(() => answer(unlockedPaths(job)))));
    try {
      render(<Editor />);
      act(() => down(spot));
      act(() => fireEvent.keyDown(document, { key: "Escape" }));
      act(() => down(spot));
      act(() => moveTo(onOldRoute));
      // The cancelled drag's answer arrives during the next drag: it is not this drag's.
      await act(async () => answers[0]!());
      expect(screen.getByText("1 cable · release to lock")).toBeInTheDocument();
      act(() => up(onOldRoute));
      expect(waypoints().map((w) => [w.position.x, w.position.y])).toEqual([[onOldRoute.x, onOldRoute.y]]);
    } finally {
      setUnlockedSource(null);
    }
  });

  it("moves it when dragged elsewhere, and the moved Waypoint stays picked", () => {
    render(<Editor />);
    const elsewhere = { x: spot.x + 300, y: spot.y + 300 };
    act(() => down(spot));
    act(() => moveTo(elsewhere));
    expect(screen.getByText("1 cable · release to lock")).toBeInTheDocument();
    act(() => up(elsewhere));
    expect(waypoints().map((w) => [w.position.x, w.position.y])).toEqual([[elsewhere.x, elsewhere.y]]);
    expect(routing().picked).toEqual({ kind: "waypoint", id: "waypoint-1", ids: ["waypoint-1"] });
    expect(screen.getByText("Moved the Waypoint")).toBeInTheDocument();
  });
});
