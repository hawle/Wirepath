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
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { cornerAt, faceAt, openingAt } from "../canvas/hitTest.ts";
import { openingShape } from "../canvas/openingShape.ts";
import { devicePose } from "../devices/geometry.ts";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";
import { planToScreen } from "../view/matrix.ts";
import { InspectorDrawer } from "../workbench/InspectorDrawer.tsx";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { routePickAt } from "./routeHit.ts";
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

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().commitPlan(routed);
  routingStore.setState({ routesOn: true, result, resultPlan: routed, running: false, hiddenCircuits: [] });
  routing().clearPick();
  resetLayout();
  sessionStore.setState({ view: VIEW, needsFit: false });
});

function Editor() {
  useGlobalKeys();
  return (
    <>
      <PlanCanvas />
      <InspectorDrawer />
    </>
  );
}

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
/** A press and release of the left button at a plan point (mm). */
function click(p: { x: number; y: number }) {
  const s = planToScreen(VIEW, p);
  fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, clientX: s.x, clientY: s.y });
  fireEvent.pointerUp(canvas(), { button: 0, pointerId: 1, clientX: s.x, clientY: s.y });
}

/** The middle of the longest attic stretch on the ground floor, and the cables on it. */
function longAtticStretch() {
  const lines = routeLines(routed, "level-1").filter((l) => l.kind === "attic");
  const length = (l: (typeof lines)[number]) => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
  const line = lines.reduce((best, l) => (length(l) > length(best) ? l : best));
  const mid = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 };
  const cableIds = lines.filter((l) => l.stretch === line.stretch).map((l) => l.cableId);
  return { mid, cableIds };
}

const levelOf = (spaceId: string) => routed.spaces.find((s) => s.id === spaceId)?.levelId;

describe("picking routes in 2D with the Select tool", () => {
  it("picks a run with every cable on it, clears the selection and opens the Inspector", () => {
    render(<Editor />);
    act(() => state().select([{ kind: "space", id: routed.spaces[0]!.id }]));
    act(() => layoutStore.getState().setInspectorOpen(false));
    const { mid, cableIds } = longAtticStretch();
    act(() => click(mid));
    const picked = routing().picked;
    expect(picked?.kind).toBe("run");
    expect(picked?.kind === "run" && [...picked.cableIds].sort()).toEqual([...cableIds].sort());
    expect(state().selection).toEqual([]);
    expect(layoutStore.getState().inspectorOpen).toBe(true);
    expect(screen.getByRole("heading", { name: "Attic run" })).toBeInTheDocument();
  });

  it("picks a Drill point and a Room junction box", () => {
    render(<Editor />);
    // A ceiling Drill point away from devices and boxes (those win over it).
    const away = (p: { x: number; y: number }) =>
      routed.devices.every((d) => {
        const pose = devicePose(routed, d);
        return pose === null || Math.hypot(pose.at.x - p.x, pose.at.y - p.y) > 150;
      }) && routed.boxes.every((b) => Math.hypot(b.position.x - p.x, b.position.y - p.y) > 150);
    const drill = result.drillPoints.find(
      (d) => d.kind === "ceiling" && d.surfaceId === "level-1" && away(d.position),
    )!;
    act(() => click(drill.position));
    expect(routing().picked).toEqual({ kind: "drill", id: drill.id });
    // A box away from Wall corners and Openings (those win over it).
    const box = routed.boxes.find(
      (b) =>
        levelOf(b.spaceId) === "level-1" &&
        cornerAt(routed.wallFaces, "level-1", b.position, 7 / VIEW.scale) === null &&
        openingAt(routed, "level-1", b.position, 6 / VIEW.scale) === null,
    )!;
    act(() => click(box.position));
    expect(routing().picked).toEqual({ kind: "box", id: box.id });
  });

  it("picks a Crossing", () => {
    render(<Editor />);
    const crossing = result.crossings[0]!;
    const [a, b] = crossing.pieces[0]!;
    act(() => click({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
    expect(routing().picked).toEqual({ kind: "crossing", id: crossing.id });
  });

  it("selects a device over a run under it", () => {
    render(<Editor />);
    // A device with a run, Drill point or box of the Routes layer under its symbol.
    const device = routed.devices.find((d) => {
      const pose = devicePose(routed, d);
      return (
        pose !== null &&
        levelOf(d.spaceId) === "level-1" &&
        routePickAt(routed, result, "level-1", pose.at, VIEW.scale, []) !== null
      );
    })!;
    const at = devicePose(routed, device)!.at;
    act(() => click(at));
    expect(state().selection).toEqual([{ kind: "device", id: device.id }]);
    expect(routing().picked).toBeNull();
  });

  it("selects an Opening over a run along its face, and a run over the face itself", () => {
    render(<Editor />);
    // A door or window with a run of the Routes layer within reach of its middle.
    const hit = routed.openings
      .map((o) => ({ o, shape: openingShape(routed, o) }))
      .filter(({ shape }) => shape !== null)
      .map(({ o, shape }) => {
        const [a, b] = shape!.gap;
        return { o, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      })
      .find(({ at }) => routePickAt(routed, result, "level-1", at, VIEW.scale, [])?.kind === "run")!;
    expect(hit).toBeDefined();
    act(() => click(hit.at));
    expect(state().selection).toEqual([{ kind: "opening", id: hit.o.id }]);
    expect(routing().picked).toBeNull();

    // On a wall-zone run away from Openings and corners, the run wins over the Wall face.
    const line = routeLines(routed, "level-1").find((l) => {
      if (l.kind !== "wall") return false;
      const mid = { x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 };
      return (
        faceAt(routed.wallFaces, "level-1", mid, 6 / VIEW.scale) !== null &&
        openingAt(routed, "level-1", mid, 6 / VIEW.scale) === null &&
        cornerAt(routed.wallFaces, "level-1", mid, 7 / VIEW.scale) === null &&
        routePickAt(routed, result, "level-1", mid, VIEW.scale, [])?.kind === "run" &&
        routed.devices.every((d) => {
          const pose = devicePose(routed, d);
          return pose === null || Math.hypot(pose.at.x - mid.x, pose.at.y - mid.y) > 150;
        })
      );
    })!;
    act(() => click({ x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 }));
    expect(routing().picked?.kind).toBe("run");
    expect(state().selection).toEqual([]);
  });

  it("picks a box over the door it sits above, and over a Wall corner", () => {
    // A box on the face right above a door, as a proposed box often sits: the first box moved
    // there (only its plan position matters).
    const door = routed.openings.find((o) => o.kind === "door" && openingShape(routed, o) !== null)!;
    const [g0, g1] = openingShape(routed, door)!.gap;
    const above = { x: (g0.x + g1.x) / 2, y: (g0.y + g1.y) / 2 };
    const onLevel = routed.boxes.filter((b) => levelOf(b.spaceId) === "level-1");
    // And a second box moved onto a Wall corner (a face's end).
    const face = routed.wallFaces.find((f) => f.levelId === "level-1")!;
    const corner = { x: face.a.x, y: face.a.y };
    const [first, second] = onLevel;
    const to = new Map([
      [first!.id, above],
      [second!.id, corner],
    ]);
    const plan = {
      ...routed,
      boxes: routed.boxes.map((b) =>
        to.has(b.id) ? { ...b, position: { ...b.position, ...to.get(b.id)! } } : b,
      ),
    };
    act(() => state().commitPlan(plan));
    render(<Editor />);
    expect(openingAt(plan, "level-1", above, 6 / VIEW.scale)).toBe(door.id);
    expect(cornerAt(plan.wallFaces, "level-1", corner, 7 / VIEW.scale)).not.toBeNull();
    for (const box of plan.boxes.filter((b) => to.has(b.id))) {
      act(() => routing().clearPick());
      act(() => click(box.position));
      expect(routing().picked).toEqual({ kind: "box", id: box.id });
      expect(state().selection).toEqual([]);
    }
  });

  it("does not pick routes with another tool, or while Routes is off", () => {
    render(<Editor />);
    const { mid } = longAtticStretch();
    act(() => state().setTool("room"));
    act(() => click(mid));
    expect(routing().picked).toBeNull();
    act(() => state().setTool("select"));
    act(() => routing().setRoutesOn(false));
    act(() => click(mid));
    expect(routing().picked).toBeNull();
  });

  it("a click on empty plan, Esc, a selection or arming a tool ends the pick", () => {
    render(<Editor />);
    const { mid } = longAtticStretch();
    act(() => click(mid));
    expect(routing().picked).not.toBeNull();
    act(() => click({ x: 40_000, y: 40_000 }));
    expect(routing().picked).toBeNull();

    act(() => click(mid));
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(routing().picked).toBeNull();

    act(() => click(mid));
    act(() => state().select([{ kind: "space", id: routed.spaces[0]!.id }]));
    expect(routing().picked).toBeNull();

    act(() => click(mid));
    act(() => state().setTool("device"));
    expect(routing().picked).toBeNull();
  });

  it("fades every cable not picked, and lights only the isolated or hovered cable", () => {
    const { container } = render(<Editor />);
    const { mid, cableIds } = longAtticStretch();
    act(() => click(mid));
    const lit = () =>
      new Set(
        [...container.querySelectorAll("[data-cable]")]
          .filter((p) => p.getAttribute("data-lit") === "on")
          .map((p) => p.getAttribute("data-cable")),
      );
    const faded = () => container.querySelectorAll('[data-cable][data-lit="off"]');
    expect(lit()).toEqual(new Set(cableIds));
    expect(faded().length).toBeGreaterThan(0);
    for (const p of faded()) expect(Number(p.getAttribute("opacity"))).toBeLessThan(0.5);

    const other = routed.cables.find(
      (c) => !cableIds.includes(c.id) && routed.routes.some((r) => r.cableId === c.id),
    )!;
    act(() => routing().setHoverCable(other.id));
    expect(lit()).toEqual(new Set([other.id]));
    act(() => routing().setHoverCable(null));
    act(() => routing().toggleIsolatedCable(cableIds[0]!));
    expect(lit()).toEqual(new Set([cableIds[0]]));
  });
});
