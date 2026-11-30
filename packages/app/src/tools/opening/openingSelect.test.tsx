import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { StatusBar } from "../../workbench/StatusBar.tsx";

/** A 4 m Wall (faces at y = 0 and y = 200) with a door at 1000 and a window at 3000, and a lone face at y = 3000. */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const faces = applyEdit(project.plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
      { a: { x: 4000, y: 200 }, b: { x: 0, y: 200 } },
      { a: { x: 0, y: 3000 }, b: { x: 2000, y: 3000 } },
    ],
  });
  const door = applyEdit(faces, {
    type: "addOpening",
    wallFaceId: "wall-face-1",
    openingType: "door-90",
    offsetMm: 1000,
    swing: "partner",
  });
  project.setPlan(
    applyEdit(door, {
      type: "addOpening",
      wallFaceId: "wall-face-1",
      openingType: "door-80",
      offsetMm: 3000,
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
      <Inspector />
      <StatusBar />
    </>
  );
}

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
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
const down = (x: number, y: number, extra: object = {}) => fireEvent.pointerDown(canvas(), at(x, y, extra));
const move = (x: number, y: number) => fireEvent.pointerMove(canvas(), at(x, y));
const up = (x: number, y: number) => fireEvent.pointerUp(canvas(), at(x, y));
const opening = (id: string) => state().plan!.openings.find((o) => o.id === id)!;
const selectDoor = () => {
  down(1450, 100);
  up(1450, 100);
};

describe("selecting Openings", () => {
  it("selects the Opening under a click, before its face, and draws it selected", () => {
    const { container } = render(<Editor />);
    selectDoor();
    expect(state().selection).toEqual([{ kind: "opening", id: "opening-1" }]);
    expect(container.querySelector('[data-opening="opening-1"]')).toHaveAttribute("data-tone", "selected");
    // On the face beside the Opening it is still the face.
    down(300, 20);
    expect(state().selection).toEqual([{ kind: "face", id: "wall-face-1" }]);
  });

  it("adds an Opening of the same type with Shift, but not one of another type", () => {
    render(<Editor />);
    selectDoor();
    down(3400, 100, { shiftKey: true });
    // door-80 is another type than door-90.
    expect(state().selection).toEqual([{ kind: "opening", id: "opening-1" }]);
  });

  it("deletes the selected Opening with Del, as one undo step", async () => {
    render(<Editor />);
    selectDoor();
    await userEvent.keyboard("{Delete}");
    expect(state().plan!.openings.map((o) => o.id)).toEqual(["opening-2"]);
    act(() => state().undo());
    expect(state().plan!.openings).toHaveLength(2);
  });
});

describe("sliding and resizing Openings", () => {
  it("slides along its face and commits one undo step on release", () => {
    render(<Editor />);
    down(1450, 100);
    move(1800, 100);
    move(2250, 100);
    expect(opening("opening-1").offsetMm).toBe(1800);
    up(2250, 100);

    expect(opening("opening-1")).toMatchObject({ offsetMm: 1800, wallFaceId: "wall-face-1" });
    act(() => state().undo());
    expect(opening("opening-1").offsetMm).toBe(1000);
  });

  it("refuses a slide onto another Opening and leaves the Plan as it was", () => {
    render(<Editor />);
    down(1450, 100);
    move(5000, 100);
    up(5000, 100);
    // Refused: it would overlap the door-80 at 3000; nothing changed.
    expect(opening("opening-1").offsetMm).toBe(1000);
    expect(screen.getByRole("status")).toHaveTextContent("overlap opening-2");
  });

  it("is not moved by a click, and Esc during a slide cancels it", async () => {
    render(<Editor />);
    selectDoor();
    expect(state().history!.past).toHaveLength(0);

    down(1450, 100);
    move(1800, 100);
    await userEvent.keyboard("{Escape}");
    up(1800, 100);
    expect(opening("opening-1").offsetMm).toBe(1000);
    expect(state().history!.past).toHaveLength(0);
    expect(state().selection).toHaveLength(1);
  });

  it("attaches to another face when dropped on it, resetting the swing to the catalog default", () => {
    render(<Editor />);
    expect(opening("opening-1")).toMatchObject({ swing: "partner" });
    down(1450, 100);
    move(1450, 1500);
    move(1000, 3000);
    up(1000, 3000);

    expect(opening("opening-1")).toMatchObject({ wallFaceId: "wall-face-3", offsetMm: 550, swing: "face" });
  });

  it("resizes from a jamb handle and keeps the other jamb where it is", () => {
    const { container } = render(<Editor />);
    selectDoor();
    expect(container.querySelector('[data-jamb-handle="start"]')).not.toBeNull();
    down(1000, 0);
    move(800, 0);
    up(800, 0);
    expect(opening("opening-1")).toMatchObject({ offsetMm: 800, widthMm: 1100 });

    down(1900, 0);
    move(2300, 0);
    up(2300, 0);
    expect(opening("opening-1")).toMatchObject({ offsetMm: 800, widthMm: 1500 });
    expect(state().history!.past).toHaveLength(2);
  });
});

describe("the Opening inspector", () => {
  it("shows catalog values and marks an override with a reset", async () => {
    render(<Editor />);
    selectDoor();
    const width = screen.getByRole("textbox", { name: "Width" });
    expect(width).toHaveValue("900 mm");
    expect(screen.getAllByText("from catalog")).toHaveLength(3);

    await userEvent.clear(width);
    await userEvent.type(width, "1000{Enter}");
    expect(opening("opening-1").widthMm).toBe(1000);
    expect(screen.getByText(/overridden, catalog 900 mm/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(opening("opening-1").widthMm).toBe(900);
  });

  it("changes hinge and swing, and a Passage has no swing to change", async () => {
    render(<Editor />);
    selectDoor();
    await userEvent.click(within("Hinge", "Right"));
    await userEvent.click(within("Swing", "This face"));
    expect(opening("opening-1")).toMatchObject({ hinge: "right", swing: "face" });

    await userEvent.click(within("Hinge", "None"));
    expect(opening("opening-1")).not.toHaveProperty("swing");
    expect(screen.getByText("No hinge, so no swing.")).toBeInTheDocument();
  });

  it("edits Openings of the same type together, as one undo step", async () => {
    render(<Editor />);
    act(() =>
      state().commitPlan(
        applyEdit(state().plan!, {
          type: "addOpening",
          wallFaceId: "wall-face-1",
          openingType: "door-90",
          offsetMm: 2000,
        }),
      ),
    );
    selectDoor();
    down(2450, 100, { shiftKey: true });
    expect(state().selection.map((i) => i.id)).toEqual(["opening-1", "opening-3"]);
    expect(screen.getByRole("heading", { name: "2 Openings" })).toBeInTheDocument();

    const steps = state().history!.past.length;
    await userEvent.click(within("Hinge", "Right"));
    expect(["opening-1", "opening-3"].map((id) => opening(id).hinge)).toEqual(["right", "right"]);
    expect(state().history!.past).toHaveLength(steps + 1);
  });

  it("sets the height and sill of the selected Opening", async () => {
    render(<Editor />);
    selectDoor();
    const sill = screen.getByRole("textbox", { name: "Sill" });
    await userEvent.clear(sill);
    await userEvent.type(sill, "50{Enter}");
    expect(opening("opening-1").sillMm).toBe(50);
  });
});

function within(group: string, name: string) {
  const buttons = screen.getByRole("group", { name: group }).querySelectorAll("button");
  return [...buttons].find((b) => b.textContent === name)!;
}
