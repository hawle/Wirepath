import { createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { StatusBar } from "../../workbench/StatusBar.tsx";
import { wallFaceOptions } from "./mode.ts";

/** An empty Level in a project measured in cm. */
let empty: Project;
beforeAll(async () => {
  empty = await createProject(createMemoryFolder(), { name: "House" });
  empty.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  empty.setPlan({ ...empty.plan, preferences: { ...empty.plan.preferences, lengthUnit: "cm" } });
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
  state().openProject(empty);
  // 0.1 px per mm with the origin at the top left: client (100, 50) is plan (1000, 500).
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
  state().setTool("wallFace");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number) => ({ button: 0, pointerId: 1, clientX: x / 10, clientY: y / 10 });
/** Move to a plan point and click there. */
const click = (x: number, y: number) => {
  fireEvent.pointerMove(canvas(), at(x, y));
  fireEvent.pointerDown(canvas(), at(x, y));
  fireEvent.pointerUp(canvas(), at(x, y));
};
const move = (x: number, y: number) => fireEvent.pointerMove(canvas(), at(x, y));
const faces = () => state().plan!.wallFaces.map((f) => [f.a.x, f.a.y, f.b.x, f.b.y]);

describe("Wall face tool, single faces", () => {
  beforeEach(() => wallFaceOptions.getState().setMode("single"));

  it("draws a polyline by clicks and adds one face per segment on Enter, as one undo step", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    click(4000, 3000);
    await userEvent.keyboard("{Enter}");

    expect(faces()).toEqual([
      [0, 0, 4000, 0],
      [4000, 0, 4000, 3000],
    ]);
    act(() => state().undo());
    expect(faces()).toEqual([]);
  });

  it("shows the Wall and its measured thickness live, before Enter", async () => {
    const { container } = render(<Editor />);
    click(0, 0);
    click(4000, 0);
    await userEvent.keyboard("{Enter}");

    click(0, 240);
    move(4000, 240);

    // Before Enter: the partner is still being drawn, yet the Wall shows with its thickness.
    expect(container.querySelector("[data-wall]")).not.toBeNull();
    expect(screen.getByText("24 cm")).toBeInTheDocument();
    expect(state().history!.gestureBase).not.toBeNull();
  });

  it("fixes the segment length to a typed value", async () => {
    render(<Editor />);
    click(0, 0);
    move(1234, 0);
    await userEvent.keyboard("3.2m");
    expect(screen.getByText("3.2m")).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Enter}");

    expect(faces()).toEqual([[0, 0, 3200, 0]]);
  });

  it("snaps a click to a nearby face endpoint", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    await userEvent.keyboard("{Enter}");
    click(4040, 30); // 5 px from the end at the current zoom
    click(4000, 3000);
    await userEvent.keyboard("{Enter}");

    expect(faces()[1]).toEqual([4000, 0, 4000, 3000]);
  });

  it("names the active snap in the status bar", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    await userEvent.keyboard("{Enter}");

    move(4040, 30);
    expect(screen.getByRole("status", { name: "Snap" })).toHaveTextContent("Endpoint");
    move(2000, 40);
    expect(screen.getByRole("status", { name: "Snap" })).toHaveTextContent("On face");
    move(6000, -40);
    expect(screen.getByRole("status", { name: "Snap" })).toHaveTextContent("In line with face");
    move(2000, 2000);
    expect(screen.queryByRole("status", { name: "Snap" })).toBeNull();
  });

  it("snaps the next corner to 90° from the previous one and draws the guide", () => {
    const { container } = render(<Editor />);
    click(1000, 1000);
    move(1040, 3000);
    expect(screen.getByRole("status", { name: "Snap" })).toHaveTextContent("Vertical");
    expect(container.querySelector("[data-snap-guide]")).not.toBeNull();
    click(1040, 3000);
    expect(state().plan!.wallFaces.map((f) => [f.b.x, f.b.y])).toEqual([[1000, 3000]]);
  });

  it("places the corner exactly under the cursor while Alt is held", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    await userEvent.keyboard("{Enter}");

    const alt = (x: number, y: number) => ({ ...at(x, y), altKey: true });
    fireEvent.pointerMove(canvas(), alt(4040, 30));
    expect(screen.getByRole("status", { name: "Snap" })).toHaveTextContent("Snapping off");
    fireEvent.pointerDown(canvas(), alt(4040, 30));
    fireEvent.pointerUp(canvas(), alt(4040, 30));
    click(4040, 3000);
    await userEvent.keyboard("{Enter}");

    expect(faces()[1]).toEqual([4040, 30, 4040, 3000]);
  });

  it("removes the last corner with Backspace", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    click(4000, 3000);
    await userEvent.keyboard("{Backspace}{Enter}");

    expect(faces()).toEqual([[0, 0, 4000, 0]]);
  });

  it("cancels the drawing on Esc, then disarms the tool on a second Esc", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    move(4000, 3000);
    await userEvent.keyboard("{Escape}");
    expect(faces()).toEqual([]);
    expect(state().history!.gestureBase).toBeNull();
    expect(state().canUndo).toBe(false);
    expect(state().tool).toBe("wallFace");

    await userEvent.keyboard("{Escape}");
    expect(state().tool).toBe("select");
  });

  it("finishes when the polyline closes on its first corner", () => {
    render(<Editor />);
    click(0, 0);
    click(3000, 0);
    click(3000, 3000);
    click(0, 0);
    expect(faces()).toHaveLength(3);
    expect(state().history!.gestureBase).toBeNull();
  });

  it("marks an unpaired stretch of the face being drawn", () => {
    render(<Editor />);
    click(0, 0);
    move(3000, 0);
    expect(screen.getByText("unpaired")).toBeInTheDocument();
  });

  it("drops the drawing when another tool is armed", () => {
    render(<Editor />);
    click(0, 0);
    move(3000, 0);
    act(() => state().setTool("select"));
    expect(faces()).toEqual([]);
    expect(state().history!.gestureBase).toBeNull();
  });
});
