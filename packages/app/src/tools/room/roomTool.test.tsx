import { applyEdit, createMemoryFolder, createProject, type Plan, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { StatusBar } from "../../workbench/StatusBar.tsx";

const p = (x: number, y: number) => ({ x, y });
const rect = (x0: number, y0: number, x1: number, y1: number) => [
  { a: p(x0, y0), b: p(x1, y0) },
  { a: p(x1, y0), b: p(x1, y1) },
  { a: p(x1, y1), b: p(x0, y1) },
  { a: p(x0, y1), b: p(x0, y0) },
];

/**
 * One Level: two rooms' worth of loop inside an outer Wall 200 mm thick (0..8000 x 0..4000 inside,
 * a partition face at x = 4000), and an open U of faces off to the right (10000..14000).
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
        ...rect(-200, -200, 8200, 4200),
        ...rect(0, 0, 8000, 4000),
        { a: p(4000, 0), b: p(4000, 4000) },
        { a: p(10000, 0), b: p(14000, 0) },
        { a: p(14000, 0), b: p(14000, 3000) },
        { a: p(14000, 3000), b: p(10000, 3000) },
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
  state().setTool("room");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const click = (x: number, y: number) => {
  const at = { button: 0, pointerId: 1, clientX: x / 10 + 100, clientY: y / 10 + 100 };
  fireEvent.pointerDown(canvas(), at);
  fireEvent.pointerUp(canvas(), at);
};

describe("Room tool", () => {
  it("makes a room of the loop around a click, selects it and focuses the Room type picker, as one undo step", () => {
    render(<Editor />);
    click(2000, 2000);

    expect(rooms()).toEqual([
      expect.objectContaining({ id: "space-2", roomType: "other", name: "Other", levelId: "level-1" }),
    ]);
    expect(state().selection).toEqual([{ kind: "space", id: "space-2" }]);
    expect(screen.getByRole("combobox", { name: "Room type" })).toHaveFocus();
    expect(state().tool).toBe("room");

    act(() => state().undo());
    expect(rooms()).toEqual([]);
  });

  it("draws the room faint with its name and area at the label point", () => {
    const { container } = render(<Editor />);
    click(2000, 2000);
    expect(container.querySelector('[data-room="space-2"]')).not.toBeNull();
    expect(within(canvas()).getByText("16.0 m²")).toBeInTheDocument();
    expect(within(canvas()).getByText("Other")).toBeInTheDocument();
  });

  it("says Not enclosed in an open loop, marks the free ends and changes nothing", () => {
    const { container } = render(<Editor />);
    const before = plan();
    click(12000, 1500);

    expect(plan()).toBe(before);
    expect(screen.getByText("Not enclosed: close the gap or draw a Room divider")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-free-end]")).toHaveLength(2);
  });

  it("selects a room by a click inside it, and a Wall by a click inside its band", () => {
    render(<Editor />);
    click(2000, 2000);
    act(() => state().clearSelection());

    click(3000, 1000);
    expect(state().selection).toEqual([{ kind: "space", id: "space-2" }]);
    expect(rooms()).toHaveLength(1);

    click(2000, -100);
    expect(state().selection).toEqual([{ kind: "wall", id: expect.stringMatching(/^wall:/) }]);
  });

  it("names a second Bedroom Bedroom 2 and renames the first to Bedroom 1, from the picker", async () => {
    render(<Editor />);
    click(2000, 2000);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Room type" }), "bedroom");
    expect(rooms().map((r) => r.name)).toEqual(["Bedroom"]);

    click(6000, 2000);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Room type" }), "bedroom");
    expect(rooms().map((r) => r.name)).toEqual(["Bedroom 1", "Bedroom 2"]);
  });

  it("renames a room from the inspector, and the typed name stays when the type changes", async () => {
    render(<Editor />);
    click(2000, 2000);
    const name = screen.getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Studio{Enter}");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Room type" }), "office");
    expect(rooms()).toEqual([expect.objectContaining({ name: "Studio", roomType: "office" })]);
  });
});

describe("Room not enclosed", () => {
  it("draws the room's outline dashed once a face of its loop is deleted", () => {
    const { container } = render(<Editor />);
    click(2000, 2000);
    expect(container.querySelector('[data-warning="room-not-enclosed"]')).toBeNull();

    // The inner face along x = 0 is wall-face-8.
    act(() => {
      state().applyEdit({ type: "deleteWallFaces", faceIds: ["wall-face-8"] });
    });
    expect(container.querySelector('[data-warning="room-not-enclosed"] path')).not.toBeNull();
  });
});
