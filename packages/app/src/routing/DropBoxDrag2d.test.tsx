import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  dropEnds,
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
import { dropHandles } from "./drops.ts";
import { dismissPinToast, pinDragStore, setUnlockedSource } from "./pinDrag.ts";
import type { UnlockedJob } from "./protocol.ts";
import { unlockedPaths } from "./unlocked.ts";
import { PinToast } from "./PinToast.tsx";
import { routingStore } from "./routingStore.ts";

/*
 * Drag Drops, Drill points and Room junction boxes on the plan (#191), with the real PlanCanvas,
 * Select tool, Inspector and toast, on the routed sample house.
 */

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
const down = (p: Pt) => {
  const s = at(p);
  fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, clientX: s.x, clientY: s.y });
};
const moveTo = (p: Pt) => {
  const s = at(p);
  fireEvent.pointerMove(canvas(), { button: 0, buttons: 1, pointerId: 1, clientX: s.x, clientY: s.y });
};
const up = (p: Pt) => {
  const s = at(p);
  fireEvent.pointerUp(canvas(), { button: 0, pointerId: 1, clientX: s.x, clientY: s.y });
};
const click = (p: Pt) => {
  down(p);
  up(p);
};

/** A proposed box on the ground floor whose own Drop rises through a Drill point. */
function boxWithDrop() {
  for (const box of routed.boxes) {
    if (box.id.startsWith("box-")) continue;
    const handles = dropHandles(routed, result.drillPoints, { kind: "box", id: box.id }, null, []);
    if (handles.length > 0 && routed.spaces.find((s) => s.id === box.spaceId)?.levelId === "level-1")
      return { box, handle: handles[0]! };
  }
  throw new Error("no box with a Drop");
}

const toastUndo = (text: string) => {
  const toast = screen.getByText(text).closest("[role=status]") as HTMLElement;
  act(() => fireEvent.click(within(toast).getByRole("button", { name: /Undo/ })));
};

describe("drag a Drop's Drill point in 2D", () => {
  it("rings a picked box; dragging the ring moves its Drill point (one ceiling Waypoint per cable end), picked, and Undo restores", () => {
    const { container } = render(<Editor />);
    const { box, handle } = boxWithDrop();
    act(() => click(box.position));
    expect(routing().picked).toEqual({ kind: "box", id: box.id });
    expect(container.querySelector(`[data-drop-ring="${box.id}"]`)).not.toBeNull();
    expect(
      screen.getByText("Drag the box to move it. Drag the ring around it to move its Drill point."),
    ).toBeInTheDocument();

    // On the ring (12 px out), not the middle.
    const ring = { x: box.position.x + 12 / VIEW.scale, y: box.position.y };
    const target = { x: handle.at.x + 1500, y: handle.at.y };
    act(() => down(ring));
    expect(pinDragStore.getState().drag?.kind).toBe("drop");
    act(() => moveTo(target));
    const cables = handle.ends.length === 1 ? "1 cable" : `${handle.ends.length} cables`;
    expect(screen.getByText(`${cables} · release to move the Drill point`)).toBeInTheDocument();
    act(() => up(target));

    const waypoints = state().plan!.waypoints;
    expect(waypoints.map((w) => ({ cableId: w.cableId, end: w.end }))).toEqual(
      handle.ends.map((e) => ({ cableId: e.cableId, end: e.end })),
    );
    expect(waypoints.every((w) => w.position.z === handle.at.z)).toBe(true);
    expect(screen.getByRole("heading", { name: "Drill point" })).toBeInTheDocument();
    expect(screen.getByText(/moved by you/)).toBeInTheDocument();

    toastUndo(`Moved the Drill point for ${cables}`);
    expect(state().plan!.waypoints).toEqual([]);
  });

  it("Put the Drill point back removes the moved Drop's ceiling Waypoints", () => {
    const { box, handle } = boxWithDrop();
    const moved = applyEdit(routed, {
      type: "moveDrop",
      ends: [...handle.ends],
      position: { x: handle.at.x + 1500, y: handle.at.y, z: handle.at.z },
    });
    open(moved);
    render(<Editor />);
    act(() =>
      routing().pick({ kind: "waypoint", id: moved.waypoints[0]!.id, ids: moved.waypoints.map((w) => w.id) }),
    );
    expect(screen.queryByRole("button", { name: "Remove Waypoint" })).toBeNull();
    act(() => fireEvent.click(screen.getByRole("button", { name: "Put the Drill point back" })));
    expect(state().plan!.waypoints).toEqual([]);
    expect(box.id).toBeTruthy();
  });

  it("drags a picked Drill point's handle, and puts the hole back when its ◆ is dragged back onto the old hole", async () => {
    const { container } = render(<Editor />);
    const { handle } = boxWithDrop();
    const drill = result.drillPoints.find((d) => d.id === handle.key)!;
    act(() => routing().pick({ kind: "drill", id: drill.id }));
    expect(container.querySelector(`[data-drop-handle="${drill.id}"]`)).not.toBeNull();
    const target = { x: drill.position.x + 1500, y: drill.position.y };
    act(() => down(drill.position));
    act(() => moveTo(target));
    act(() => up(target));
    const moved = state().plan!.waypoints;
    const ends = dropHandles(routed, result.drillPoints, { kind: "drill", id: drill.id }, null, [])[0]!.ends;
    expect(moved.map((w) => ({ cableId: w.cableId, end: w.end }))).toEqual(
      ends.map((e) => ({ cableId: e.cableId, end: e.end })),
    );
    const spot = moved[0]!.position;

    const asked: { job: UnlockedJob; answer: (paths: ReturnType<typeof unlockedPaths>) => void }[] = [];
    setUnlockedSource((job) => new Promise((answer) => asked.push({ job, answer })));
    try {
      act(() => down(spot));
      act(() => moveTo(drill.position));
      expect(screen.getByText(/release to move the Drill point/)).toBeInTheDocument();
      await act(async () => asked[0]!.answer(unlockedPaths(asked[0]!.job)));
      expect(screen.getByText("Release to put the Drill point back")).toBeInTheDocument();
      act(() => up(drill.position));
      expect(state().plan!.waypoints).toEqual([]);
    } finally {
      setUnlockedSource(null);
    }
  });

  it("gives a ceiling light's own Drop no handle (it moves with the light)", () => {
    const lights = new Set(routed.devices.filter((d) => d.mount === "ceiling").map((d) => d.id));
    const lightDrill = result.drillPoints.find((d) =>
      d.cableIds.some((id) => {
        const c = routed.cables.find((x) => x.id === id)!;
        return d.kind === "ceiling" && (lights.has(c.to) || lights.has(c.from)) && d.cableIds.length === 1;
      }),
    )!;
    expect(dropEnds(routed, lightDrill)).toEqual([]);
  });
});

describe("drag a Room junction box in 2D", () => {
  it("drags a picked box: locked with a pin dot, the Inspector says so with Unlock, and Undo restores", () => {
    const { container } = render(<Editor />);
    const { box } = boxWithDrop();
    act(() => click(box.position));
    expect(container.querySelector("[data-box-pin]")).toBeNull();
    const target = { x: box.position.x + 1000, y: box.position.y };
    act(() => down(box.position));
    act(() => moveTo(target));
    expect(screen.getByText("Release to move the box")).toBeInTheDocument();
    expect(container.querySelector("[data-box-ghost]")).not.toBeNull();
    // Nothing changes until release.
    expect(state().plan!.boxes.find((b) => b.id === box.id)!.position).toEqual(box.position);
    act(() => up(target));

    const moved = state().plan!.boxes.find((b) => b.id === box.id)!;
    expect(moved).toMatchObject({
      position: {
        x: Math.round(target.x / 100) * 100,
        y: Math.round(target.y / 100) * 100,
        z: box.position.z,
      },
      locked: true,
      moved: true,
    });
    expect(routing().picked).toEqual({ kind: "box", id: box.id });
    expect(container.querySelector(`[data-box-pin="${box.id}"]`)).not.toBeNull();
    expect(screen.getByText("Moved by you, so locked here")).toBeInTheDocument();

    toastUndo("Moved the box, locked here");
    expect(state().plan!.boxes.find((b) => b.id === box.id)).toEqual(box);
  });

  it("Unlock sends the moved box back to the proposal and takes its pin dot away", () => {
    const { box } = boxWithDrop();
    open(
      applyEdit(routed, {
        type: "moveBoxTo",
        boxId: box.id,
        position: { x: box.position.x + 1000, y: box.position.y },
      }),
    );
    const { container } = render(<Editor />);
    act(() => routing().pick({ kind: "box", id: box.id }));
    expect(container.querySelector(`[data-box-pin="${box.id}"]`)).not.toBeNull();
    act(() => fireEvent.click(screen.getByRole("button", { name: "Unlock" })));
    const after = state().plan!.boxes.find((b) => b.id === box.id)!;
    expect(after.position).toEqual(box.position);
    expect(after.moved).toBeUndefined();
    expect(container.querySelector("[data-box-pin]")).toBeNull();
    expect(screen.queryByText("Moved by you, so locked here")).toBeNull();
  });
});
