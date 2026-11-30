import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { StatusBar } from "../../workbench/StatusBar.tsx";

/**
 * wall-face-1 runs along y = 0 from 0 to 4000; wall-face-2 joins its end b and runs down to
 * (4000, 3000); wall-face-3 ends on wall-face-1 at x = 1500 (a T-junction); wall-face-4 runs down
 * from wall-face-1's end a and has a door near its own end a.
 */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const traced = applyEdit(project.plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
      { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
      { a: { x: 1500, y: 0 }, b: { x: 1500, y: 3000 } },
      { a: { x: 0, y: 0 }, b: { x: 0, y: 3000 } },
    ],
  });
  project.setPlan(
    applyEdit(traced, {
      type: "addOpening",
      wallFaceId: "wall-face-4",
      offsetMm: 200,
      openingType: "door-80",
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
  act(() => state().select([{ kind: "face", id: "wall-face-1" }]));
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
const ends = (id: string) => {
  const f = state().plan!.wallFaces.find((w) => w.id === id)!;
  return [f.a, f.b];
};

describe("dragging a face by its midpoint handle", () => {
  it("shows the handle on the selected face only", () => {
    const { container } = render(<Editor />);
    expect(container.querySelectorAll("[data-face-handle]")).toHaveLength(1);
    expect(container.querySelector('[data-face-handle="wall-face-1"]')).not.toBeNull();
  });

  it("moves the face straight across, carrying what is joined to it, and commits one undo step", () => {
    render(<Editor />);
    const before = state().plan!;

    down(2000, 0);
    // The pointer wanders along the face too; only the move across counts, in 1 cm steps.
    move(2600, 1234);
    expect(ends("wall-face-1")).toEqual([
      { x: 0, y: 1230 },
      { x: 4000, y: 1230 },
    ]);
    expect(screen.getByText("+1230 mm")).toBeInTheDocument();
    up(2600, 1234);

    expect(ends("wall-face-2")[0]).toEqual({ x: 4000, y: 1230 });
    expect(ends("wall-face-3")[0]).toEqual({ x: 1500, y: 1230 });
    expect(state().history!.gestureBase).toBeNull();
    expect(state().selection).toEqual([{ kind: "face", id: "wall-face-1" }]);

    act(() => state().undo());
    expect(state().plan!.wallFaces).toEqual(before.wallFaces);
  });

  it("tells the user once in the status bar when a shortened face pulled an Opening back", () => {
    render(<Editor />);
    down(2000, 0);
    // wall-face-4 loses 1000 mm at its end a, where its door is.
    move(2000, 1000);
    up(2000, 1000);
    expect(state().plan!.openings[0]!.offsetMm).toBe(0);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("moved back onto");

    // The next action clears it.
    down(2000, 2000);
    up(2000, 2000);
    expect(screen.getByRole("contentinfo")).not.toHaveTextContent("moved back onto");
  });

  it("cancels with Esc, leaving the plan and the undo stack as they were", async () => {
    render(<Editor />);
    const before = state().plan!;
    down(2000, 0);
    move(2000, 700);
    await userEvent.keyboard("{Escape}");
    expect(state().plan).toBe(before);
    up(2000, 700);
    expect(state().plan).toBe(before);
    expect(state().canUndo).toBe(false);
  });
});
