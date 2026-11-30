import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { sessionStore } from "../session/store.ts";

/** One Level with two faces 20 cm apart: a Wall. */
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
        { a: { x: 0, y: 200 }, b: { x: 4000, y: 200 } },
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
  return <PlanCanvas />;
}

beforeEach(() => {
  state().closeProject();
  state().openProject(project);
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const click = (x: number, y: number) =>
  fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, clientX: x / 10, clientY: y / 10 });

describe("selecting and deleting Wall faces", () => {
  it("selects the face under a click and draws it selected; a click on nothing clears", () => {
    const { container } = render(<Editor />);
    click(2000, 30);
    expect(state().selection).toEqual([{ kind: "face", id: "wall-face-1" }]);
    expect(container.querySelector('[data-selected-face="wall-face-1"]')).not.toBeNull();
    click(2000, 1000);
    expect(state().selection).toEqual([]);
  });

  it("deletes the selected face with Del as one undo step, leaving its partner unpaired", async () => {
    render(<Editor />);
    click(2000, 190);
    await userEvent.keyboard("{Delete}");

    expect(state().plan!.wallFaces.map((f) => f.id)).toEqual(["wall-face-1"]);
    expect(state().plan!.walls.map((w) => w.faceIds)).toEqual([["wall-face-1"]]);
    expect(state().selection).toEqual([]);
    act(() => state().undo());
    expect(state().plan!.wallFaces).toHaveLength(2);
  });
});
