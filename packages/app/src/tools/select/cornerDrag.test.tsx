import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { StatusBar } from "../../workbench/StatusBar.tsx";

/**
 * A 200 mm Wall (faces at y = 0 and y = 200, 4 m long) with wall-face-3 joined to the end of
 * wall-face-1 at (4000, 0) and running down to (4000, 3000).
 */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  project.setPlan(
    applyEdit(project.plan, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [
        { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
        { a: { x: 0, y: 200 }, b: { x: 3800, y: 200 } },
        { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
      ],
    }),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

const state = () => sessionStore.getState();

function Editor() {
  useGlobalKeys();
  return (
    <>
      <PlanCanvas />
      <StatusBar />
    </>
  );
}

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
  // 0.1 px per mm, plan origin at the canvas's top left: client px = plan mm / 10.
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number, extra: object = {}) => ({
  button: 0,
  pointerId: 1,
  clientX: x / 10,
  clientY: y / 10,
  ...extra,
});
const down = (x: number, y: number) => fireEvent.pointerDown(canvas(), at(x, y));
const move = (x: number, y: number, extra: object = {}) => fireEvent.pointerMove(canvas(), at(x, y, extra));
const up = (x: number, y: number) => fireEvent.pointerUp(canvas(), at(x, y));
const face = (id: string) => state().plan!.wallFaces.find((f) => f.id === id)!;
const unpairedMarkers = (container: HTMLElement) =>
  container.querySelectorAll('[data-warning="unpaired-wall-face"]').length;

describe("dragging a corner", () => {
  it("moves every face end at the corner, previewed live and committed on release as one undo step", () => {
    const { container } = render(<Editor />);
    const before = state().plan!;
    const markers = unpairedMarkers(container);

    down(4000, 0);
    move(5000, 100);
    // The preview has the corner moved and the Walls paired again...
    expect(face("wall-face-1").b).toEqual({ x: 5000, y: 0 });
    expect(face("wall-face-3").a).toEqual({ x: 5000, y: 0 });
    expect(
      state().plan!.walls.some((w) => w.faceIds.join() === "wall-face-1" && w.spans[0].fromMm === 3800),
    ).toBe(true);
    // ...but Warnings wait for the drag to end.
    expect(unpairedMarkers(container)).toBe(markers);

    up(5000, 100);
    expect(face("wall-face-1").b).toEqual({ x: 5000, y: 0 });
    expect(state().history!.gestureBase).toBeNull();

    act(() => state().undo());
    expect(state().plan!.wallFaces).toEqual(before.wallFaces);
  });

  it("sticks to the line of a face meeting there and names it in the status bar, then breaks free", () => {
    render(<Editor />);
    down(4000, 0);
    move(4500, 150);
    expect(face("wall-face-1").b).toEqual({ x: 4500, y: 0 });
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Along face");

    move(4500, 250);
    expect(face("wall-face-1").b).toEqual({ x: 4500, y: 0 });
    move(4500, 400);
    expect(face("wall-face-1").b).toEqual({ x: 4500, y: 400 });
    up(4500, 400);
    expect(face("wall-face-3").a).toEqual({ x: 4500, y: 400 });
  });

  it("moves freely with Alt held", () => {
    render(<Editor />);
    down(4000, 0);
    move(4500, 150, { altKey: true });
    expect(face("wall-face-1").b).toEqual({ x: 4500, y: 150 });
  });

  it("cancels with Esc, leaving the plan and the undo stack as they were", async () => {
    render(<Editor />);
    const before = state().plan!;
    down(4000, 0);
    move(5000, 0);
    await userEvent.keyboard("{Escape}");
    expect(state().plan).toBe(before);
    up(5000, 0);
    expect(state().plan).toBe(before);
    expect(state().canUndo).toBe(false);
  });

  it("is a click when the pointer does not move: it selects what is there and changes nothing", () => {
    render(<Editor />);
    const before = state().plan!;
    down(4000, 0);
    up(4000, 0);
    expect(state().plan).toBe(before);
    expect(state().selection).toHaveLength(1);
    expect(state().selection[0]!.kind).toBe("face");
  });
});

describe("selecting with a click", () => {
  it("selects the Wall band between two faces", () => {
    const { container } = render(<Editor />);
    down(2000, 100);
    up(2000, 100);
    expect(state().selection).toEqual([
      { kind: "wall", id: state().plan!.walls.find((w) => w.faceIds.length === 2)!.id },
    ]);
    expect(container.querySelector("[data-selected-wall]")).not.toBeNull();
  });
});
