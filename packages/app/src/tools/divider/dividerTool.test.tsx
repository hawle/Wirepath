import { applyEdit, createMemoryFolder, createProject, type Plan, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { SplitRoomDialog } from "../../rooms/SplitRoomDialog.tsx";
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
      <SplitRoomDialog />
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

// `hidden`: the split dialog opens on the press of the last click and, being modal, hides the page from the accessibility tree before the release.
const canvas = () => screen.getByRole("img", { name: "Ground floor plan", hidden: true });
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
/** Answer the split dialog with its preselected part. */
const accept = () => fireEvent.click(screen.getByRole("button", { name: "Split" }));

describe("Room divider tool", () => {
  it("runs face to face with corners, splits the room and selects the new part, as one undo step", () => {
    render(<Editor />);
    click(2500, 30); // snaps onto the top face
    click(2500, 2500);
    click(6020, 2500); // onto the right face: finishes, then asks which part keeps the room
    accept();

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
    accept();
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
    accept(); // the split dialog is modal now: it hides the inspector until answered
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
    accept();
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
    accept();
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
    accept();
    click(0, 2000);
    click(3000, 2000);
    accept();
    expect(plan().roomDividers.map((d) => d.polyline)).toEqual([
      [p(3000, 0), p(3000, 4000)],
      [p(0, 2000), p(3000, 2000)],
    ]);
    expect(rooms()).toHaveLength(3);
  });
});

describe("choosing which part of a split room keeps its name and type", () => {
  /** A divider across the kitchen: the smaller part is 3500 x 2500 at the top right. */
  const drawDivider = () => {
    click(2500, 30);
    click(2500, 2500);
    click(6020, 2500);
  };
  const parts = (container: HTMLElement) => ({
    keep: container.querySelector('[data-split-part="keep"]'),
    other: container.querySelector('[data-split-part="other"]'),
  });
  const outline = (id: string) => {
    const room = plan().spaces.find((s) => s.id === id);
    return room?.kind === "room" ? room.polygon.outline.map((q) => `${q.x},${q.y}`).sort() : [];
  };
  const smaller = ["2500,0", "6000,0", "6000,2500", "2500,2500"].sort();

  it("asks before committing, with the larger part preselected and both parts highlighted", () => {
    const { container } = render(<Editor />);
    drawDivider();

    expect(screen.getByRole("alertdialog", { name: "Which part is Kitchen?" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Larger part/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Smaller part/ })).not.toBeChecked();
    expect(parts(container).keep).not.toBeNull();
    expect(parts(container).other).not.toBeNull();
    expect(state().canUndo).toBe(false);
    expect(screen.getByRole("button", { name: "Split" })).toHaveFocus();
  });

  it("keeps the larger part with Enter, and opens the Room type picker of the new room", async () => {
    render(<Editor />);
    drawDivider();
    await userEvent.keyboard("{Enter}");

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(rooms().map((r) => [r.id, r.name])).toEqual([
      ["space-2", "Kitchen"],
      ["space-3", "Kitchen 2"],
    ]);
    expect(outline("space-3")).toEqual(smaller);
    expect(state().selection).toEqual([{ kind: "space", id: "space-3" }]);
    expect(screen.getByRole("combobox", { name: "Room type" })).toHaveFocus();
  });

  it("keeps the other part when it is chosen: it keeps the id and name, the larger part is the new room", async () => {
    const { container } = render(<Editor />);
    drawDivider();
    const larger = parts(container).keep!.getAttribute("d");
    await userEvent.click(screen.getByRole("radio", { name: /^Smaller part/ }));
    expect(parts(container).keep!.getAttribute("d")).not.toBe(larger);

    await userEvent.click(screen.getByRole("button", { name: "Split" }));

    expect(rooms().map((r) => [r.id, r.name])).toEqual([
      ["space-2", "Kitchen"],
      ["space-3", "Kitchen 2"],
    ]);
    expect(outline("space-2")).toEqual(smaller);
    expect(state().selection).toEqual([{ kind: "space", id: "space-3" }]);
    expect(screen.getByRole("combobox", { name: "Room type" })).toHaveFocus();
    act(() => state().undo());
    expect(plan().roomDividers).toEqual([]);
    expect(state().canUndo).toBe(false);
  });

  it("reverts the whole gesture on Cancel and on Esc", async () => {
    render(<Editor />);
    drawDivider();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(plan()).toBe(project.plan);
    expect(state().canUndo).toBe(false);

    drawDivider();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(plan()).toBe(project.plan);
    expect(state().canUndo).toBe(false);
  });
});
