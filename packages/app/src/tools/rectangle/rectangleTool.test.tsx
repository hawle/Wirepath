import { applyEdit, createMemoryFolder, createProject, type Plan, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { StatusBar } from "../../workbench/StatusBar.tsx";

let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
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
  // 0.1 px per mm: client (x, y) is plan (10x - 1000, 10y - 1000).
  sessionStore.setState({ view: { scale: 0.1, x: 100, y: 100 }, needsFit: false });
  state().setTool("rectangle");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number) => ({
  pointerId: 1,
  clientX: x / 10 + 100,
  clientY: y / 10 + 100,
});
const down = (x: number, y: number) => fireEvent.pointerDown(canvas(), { button: 0, ...at(x, y) });
const move = (x: number, y: number) => fireEvent.pointerMove(canvas(), at(x, y));
const up = (x: number, y: number) => fireEvent.pointerUp(canvas(), { button: 0, ...at(x, y) });

describe("Rectangle room tool", () => {
  it("adds four faces and one room in one undo step, selects the room and focuses the Room type", () => {
    render(<Editor />);
    down(0, 0);
    move(2000, 1500);
    move(4000, 3000);
    up(4000, 3000);

    expect(plan().wallFaces).toHaveLength(4);
    expect(rooms()).toEqual([expect.objectContaining({ roomType: "other", name: "Other" })]);
    expect(state().selection).toEqual([{ kind: "space", id: rooms()[0]!.id }]);
    expect(screen.getByRole("combobox", { name: "Room type" })).toHaveFocus();
    expect(state().tool).toBe("rectangle");

    act(() => state().undo());
    expect(plan().wallFaces).toHaveLength(0);
    expect(rooms()).toEqual([]);
  });

  it("shows the faces while dragging, and a drag that comes back to nothing changes nothing", () => {
    render(<Editor />);
    down(0, 0);
    move(4000, 3000);
    expect(plan().wallFaces).toHaveLength(4);
    move(0, 3000);
    expect(plan().wallFaces).toHaveLength(0);
    up(0, 3000);
    expect(rooms()).toEqual([]);
  });

  it("fixes the width and height by typing, in any unit, growing toward the cursor", async () => {
    render(<Editor />);
    down(0, 0);
    move(-1000, 1000);
    await userEvent.keyboard("4m");
    await userEvent.keyboard("{Tab}3.5m");
    expect(screen.getByLabelText("Typed value")).toHaveTextContent("3.5m");
    up(-1000, 1000);

    const xs = plan().wallFaces.flatMap((f) => [f.a.x, f.b.x]);
    const ys = plan().wallFaces.flatMap((f) => [f.a.y, f.b.y]);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-4000, 0]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([0, 3500]);
    expect(rooms()).toHaveLength(1);
  });

  it("Escape cancels the drag", async () => {
    render(<Editor />);
    down(0, 0);
    move(4000, 3000);
    await userEvent.keyboard("{Escape}");
    expect(plan().wallFaces).toHaveLength(0);
    up(4000, 3000);
    expect(plan().wallFaces).toHaveLength(0);
  });

  it("snaps its corners to existing corners", () => {
    state().applyEdit({
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: { x: 0, y: 0 }, b: { x: 0, y: -5000 } }],
    });
    render(<Editor />);
    down(30, 20);
    move(3000, 3000);
    up(3000, 3000);
    const faces = plan().wallFaces.filter((f) => f.id !== "wall-face-1");
    expect(faces[0]!.a).toEqual({ x: 0, y: 0 });
  });

  it("refuses a rectangle drawn over existing faces, with a hint, and changes nothing", () => {
    state().applyEdit({
      type: "addWallFaces",
      levelId: "level-1",
      faces: [
        { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
        { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
        { a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 } },
        { a: { x: 0, y: 3000 }, b: { x: 0, y: 0 } },
      ],
    });
    render(<Editor />);
    down(0, 0);
    move(4000, 3000);
    expect(screen.getByText(/The rectangle lies on existing Wall faces/)).toBeInTheDocument();
    up(4000, 3000);
    expect(plan().wallFaces).toHaveLength(4);
    expect(rooms()).toEqual([]);
    expect(screen.getByText(/Use Room \(M\)/)).toBeInTheDocument();
  });

  it("refuses a rectangle with a single edge on an existing face, but not one that only touches a corner", () => {
    state().applyEdit({
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: { x: 0, y: 0 }, b: { x: 0, y: 5000 } }],
    });
    render(<Editor />);
    down(0, 500);
    move(3000, 3000);
    up(3000, 3000);
    expect(plan().wallFaces).toHaveLength(1);

    down(0, -3000);
    move(3000, 0);
    up(3000, 0);
    expect(plan().wallFaces).toHaveLength(5);
  });

  it("pairs a new face with an existing parallel face as a Wall", () => {
    state().applyEdit({
      type: "addWallFaces",
      levelId: "level-1",
      faces: [{ a: { x: 3200, y: 0 }, b: { x: 3200, y: 3000 } }],
    });
    render(<Editor />);
    down(0, 0);
    move(3000, 3000);
    up(3000, 3000);
    expect(plan().walls.some((w) => w.faceIds.length === 2)).toBe(true);
  });

  it("names a second Bedroom Bedroom 2 from the picker", async () => {
    render(<Editor />);
    down(0, 0);
    up(3000, 3000);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Room type" }), "bedroom");
    down(6000, 0);
    up(9000, 3000);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Room type" }), "bedroom");
    expect(rooms().map((r) => r.name)).toEqual(["Bedroom 1", "Bedroom 2"]);
  });
});
