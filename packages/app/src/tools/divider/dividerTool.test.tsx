import { applyEdit, createMemoryFolder, createProject, type Plan, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { StatusBar } from "../../workbench/StatusBar.tsx";

const p = (x: number, y: number) => ({ x, y });

/** One Level: a 6 x 4 m open-plan kitchen (space-2) of four single faces. */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const corners = [p(0, 0), p(6000, 0), p(6000, 4000), p(0, 4000)];
  project.setPlan(
    applyEdit(project.plan, {
      type: "batch",
      edits: [
        {
          type: "addWallFaces",
          levelId: "level-1",
          faces: corners.map((a, i) => ({ a, b: corners[(i + 1) % 4]! })),
        },
        { type: "addRoom", levelId: "level-1", point: p(1000, 1000), name: "Kitchen", roomType: "kitchen" },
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
const plan = () => state().plan!;
const rooms = (of: Plan = plan()) => of.spaces.filter((s) => s.kind === "room");

function Editor() {
  useGlobalKeys();
  return (
    <>
      <PlanCanvas />
      <Inspector />
      <StatusBar />
    </>
  );
}

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
  // 0.1 px per mm, origin at the top left plus 100 px: client (x, y) is plan (10x - 1000, 10y - 1000).
  sessionStore.setState({ view: { scale: 0.1, x: 100, y: 100 }, needsFit: false });
  state().setTool("divider");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const client = (x: number, y: number) => ({ clientX: x / 10 + 100, clientY: y / 10 + 100 });
const move = (x: number, y: number) => fireEvent.pointerMove(canvas(), { pointerId: 1, ...client(x, y) });
const press = (x: number, y: number) => {
  move(x, y);
  fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, ...client(x, y) });
};
const release = (x: number, y: number) =>
  fireEvent.pointerUp(canvas(), { button: 0, pointerId: 1, ...client(x, y) });
const click = (x: number, y: number) => {
  press(x, y);
  release(x, y);
};

describe("Room divider tool", () => {
  it("runs face to face with corners, splits the room and selects the new part, as one undo step", () => {
    render(<Editor />);
    click(2500, 30); // snaps onto the top face
    click(2500, 2500);
    click(6020, 2500); // onto the right face: finishes

    expect(plan().roomDividers).toEqual([
      expect.objectContaining({ id: "room-divider-1", polyline: [p(2500, 0), p(2500, 2500), p(6000, 2500)] }),
    ]);
    expect(rooms().map((r) => [r.id, r.name])).toEqual([
      ["space-2", "Kitchen"],
      ["space-3", "Kitchen 2"],
    ]);
    expect(state().selection).toEqual([{ kind: "space", id: "space-3" }]);
    expect(screen.getByRole("combobox", { name: "Room type" })).toHaveFocus();

    act(() => state().undo());
    expect(plan().roomDividers).toEqual([]);
    expect(plan().spaces).toEqual(project.plan.spaces);
    expect(state().canUndo).toBe(false);
  });

  it("starts only on a Wall face or a divider", () => {
    render(<Editor />);
    click(3000, 2000);
    expect(screen.getByText("Start a Room divider on a Wall face or another divider")).toBeInTheDocument();
    click(3000, 0);
    click(3000, 2000);
    expect(plan().roomDividers).toEqual([]);
  });

  it("finishes on Enter only on a face; Backspace removes a corner and Esc cancels", async () => {
    render(<Editor />);
    click(3000, 0);
    click(3000, 2000);
    await userEvent.keyboard("{Enter}");
    expect(screen.getByText("A Room divider ends on a Wall face or another divider")).toBeInTheDocument();
    expect(plan().roomDividers).toEqual([]);

    await userEvent.keyboard("{Backspace}{Backspace}");
    click(3000, 2000);
    expect(screen.getByText("Start a Room divider on a Wall face or another divider")).toBeInTheDocument();

    click(3000, 0);
    await userEvent.keyboard("{Escape}");
    expect(state().tool).toBe("divider");
    click(0, 2000);
    click(3000, 2000);
    click(3000, 4000);
    expect(plan().roomDividers).toEqual([
      expect.objectContaining({ polyline: [p(0, 2000), p(3000, 2000), p(3000, 4000)] }),
    ]);
  });

  it("places a corner at a typed length along the cursor", async () => {
    render(<Editor />);
    click(2000, 0);
    move(2000, 1300);
    await userEvent.keyboard("1500{Enter}");
    click(0, 1500);
    expect(plan().roomDividers[0]!.polyline).toEqual([p(2000, 0), p(2000, 1500), p(0, 1500)]);
  });

  it("leaves a divider selectable with Select: highlighted, named in the inspector", () => {
    const { container } = render(<Editor />);
    click(4000, 0);
    click(4000, 4000);
    act(() => state().setTool("select"));
    click(4030, 1000);

    expect(state().selection).toEqual([{ kind: "divider", id: "room-divider-1" }]);
    expect(container.querySelector('[data-selected-divider="room-divider-1"]')).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Room divider" })).toBeInTheDocument();
  });

  it("drags a corner of the selected divider with Select; the rooms follow, one undo step", () => {
    const { container } = render(<Editor />);
    click(2500, 0);
    click(2500, 2500);
    click(6000, 2500);
    act(() => state().setTool("select"));
    click(2500, 1200);
    expect(container.querySelector(`[data-corner="2500,2500"]`)).not.toBeNull();
    const before = plan();

    press(2500, 2500);
    move(3000, 3000);
    release(3000, 3000);

    expect(plan().roomDividers[0]!.polyline).toEqual([p(2500, 0), p(3000, 3000), p(6000, 2500)]);
    const smaller = plan().spaces.find((s) => s.id === "space-3");
    expect(smaller?.kind === "room" && smaller.polygon.outline).toContainEqual(p(3000, 3000));
    act(() => state().undo());
    expect(plan()).toBe(before);
  });

  it("refuses to drag a divider's end off the faces", () => {
    render(<Editor />);
    click(3000, 0);
    click(3000, 4000);
    act(() => state().setTool("select"));
    click(3000, 2000);
    const before = plan();

    press(3000, 0);
    move(3000, 1000);
    expect(screen.getByText("A Room divider ends on a Wall face or another divider")).toBeInTheDocument();
    release(3000, 1000);
    expect(plan()).toBe(before);
  });

  it("ends on another divider", () => {
    render(<Editor />);
    click(3000, 0);
    click(3000, 4000);
    click(0, 2000);
    click(3000, 2000);
    expect(plan().roomDividers.map((d) => d.polyline)).toEqual([
      [p(3000, 0), p(3000, 4000)],
      [p(0, 2000), p(3000, 2000)],
    ]);
    expect(rooms()).toHaveLength(3);
  });
});
