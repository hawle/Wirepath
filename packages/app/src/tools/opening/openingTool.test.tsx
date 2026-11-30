import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { Inspector } from "../../workbench/Inspector.tsx";
import { StatusBar } from "../../workbench/StatusBar.tsx";
import { openingOptions } from "./state.ts";

/** One Level with a 4 m Wall (faces at y = 0 and y = 200) and a lone face at y = 3000. */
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
        { a: { x: 4000, y: 200 }, b: { x: 0, y: 200 } },
        { a: { x: 0, y: 3000 }, b: { x: 2000, y: 3000 } },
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
      <Inspector />
      <StatusBar />
    </>
  );
}

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
  openingOptions.getState().setType("door-90");
  state().setTool("opening");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number) => ({ button: 0, pointerId: 1, clientX: x / 10, clientY: y / 10 });
const move = (x: number, y: number) => fireEvent.pointerMove(canvas(), at(x, y));
const click = (x: number, y: number) => {
  move(x, y);
  fireEvent.pointerDown(canvas(), at(x, y));
  fireEvent.pointerUp(canvas(), at(x, y));
};
const openings = () => state().plan!.openings;

describe("Opening tool", () => {
  it("places the catalog width centred on a click, as one undo step", () => {
    render(<Editor />);
    click(2000, 30);

    expect(openings()).toMatchObject([
      { id: "opening-1", wallFaceId: "wall-face-1", type: "door-90", offsetMm: 1550, widthMm: 900 },
    ]);
    act(() => state().undo());
    expect(openings()).toEqual([]);
  });

  it("places the armed type, which stays armed for the next click", () => {
    render(<Editor />);
    act(() => openingOptions.getState().setType("window-120"));
    click(1000, 30);
    click(3000, 30);

    expect(openings().map((o) => [o.type, o.kind, o.widthMm])).toEqual([
      ["window-120", "window", 1200],
      ["window-120", "window", 1200],
    ]);
    expect(state().tool).toBe("opening");
  });

  it("sets a custom width by dragging along the face, as one undo step", () => {
    render(<Editor />);
    move(1000, 30);
    fireEvent.pointerDown(canvas(), at(1000, 30));
    move(1600, 30);
    // The plan shows the Opening while dragging.
    expect(openings()).toHaveLength(1);
    move(2200, 30);
    fireEvent.pointerUp(canvas(), at(2200, 30));

    expect(openings()).toMatchObject([{ offsetMm: 1000, widthMm: 1200, type: "door-90" }]);
    act(() => state().undo());
    expect(openings()).toEqual([]);
  });

  it("drags from right to left too, and Esc during a drag cancels it", async () => {
    render(<Editor />);
    move(2500, 30);
    fireEvent.pointerDown(canvas(), at(2500, 30));
    move(1500, 30);
    await userEvent.keyboard("{Escape}");
    fireEvent.pointerUp(canvas(), at(1500, 30));
    expect(openings()).toEqual([]);
    expect(state().tool).toBe("opening");

    move(2500, 30);
    fireEvent.pointerDown(canvas(), at(2500, 30));
    move(1500, 30);
    fireEvent.pointerUp(canvas(), at(1500, 30));
    expect(openings()).toMatchObject([{ offsetMm: 1500, widthMm: 1000 }]);
  });

  it("flips the swing with F and cycles the hinge with G before placing", async () => {
    render(<Editor />);
    await userEvent.keyboard("f");
    await userEvent.keyboard("g");
    click(1000, 30);
    expect(openings()[0]).toMatchObject({ hinge: "right", swing: "partner" });

    // G again: none; the swing is gone with the hinge.
    await userEvent.keyboard("g");
    click(3000, 30);
    expect(openings()[1]).toMatchObject({ hinge: "none" });
    expect(openings()[1]).not.toHaveProperty("swing");
  });

  it("gives a Passage no swing: F does nothing", async () => {
    render(<Editor />);
    act(() => openingOptions.getState().setType("passage"));
    await userEvent.keyboard("f");
    click(1000, 30);
    expect(openings()[0]).toMatchObject({ type: "passage", hinge: "none" });
    expect(openings()[0]).not.toHaveProperty("swing");
  });

  it("refuses an overlapping Opening with the engine's reason in the status bar", () => {
    render(<Editor />);
    click(2000, 30);
    click(2300, 30);

    expect(openings()).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("overlap opening-1");
  });

  it("shows the distances to both face ends while placing", () => {
    const { container } = render(<Editor />);
    move(1000, 30);
    expect(container.querySelector("[data-tool-overlay='opening']")).not.toBeNull();
    expect(container.textContent).toContain("550 mm");
    expect(container.textContent).toContain("2550 mm");
  });

  it("places a typed width", async () => {
    render(<Editor />);
    move(2000, 30);
    await userEvent.keyboard("1200");
    fireEvent.pointerDown(canvas(), at(2000, 30));
    fireEvent.pointerUp(canvas(), at(2000, 30));
    expect(openings()).toMatchObject([{ offsetMm: 1400, widthMm: 1200 }]);
  });

  it("puts nothing off a face and says so", () => {
    render(<Editor />);
    click(2000, 1500);
    expect(openings()).toEqual([]);
    expect(screen.getByRole("status")).toHaveTextContent("Move onto a Wall face.");
  });

  it("lists the catalog's Opening types in the inspector; picking one arms it", async () => {
    render(<Editor />);
    for (const name of [
      "Door 90",
      "Door 80",
      "Passage",
      "Window 120",
      "Window 60",
      "Patio door",
      "Fixed glazing",
    ]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    await userEvent.click(screen.getByRole("button", { name: /^Window 60/ }));
    click(2000, 30);
    expect(openings()[0]).toMatchObject({ type: "window-60", widthMm: 600 });
  });

  it("changes the hinge and swing to place with from the inspector", async () => {
    render(<Editor />);
    await userEvent.click(screen.getByRole("button", { name: "Right" }));
    await userEvent.click(screen.getByRole("button", { name: "Far face" }));
    click(2000, 30);
    expect(openings()[0]).toMatchObject({ hinge: "right", swing: "partner" });
  });

  it("leaves the tool on Esc when nothing is being placed", async () => {
    render(<Editor />);
    await userEvent.keyboard("{Escape}");
    expect(state().tool).toBe("select");
  });
});
