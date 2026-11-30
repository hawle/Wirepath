import { createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { rememberImagePixels } from "../../underlay/pixels.ts";
import type { PixelGrid } from "../../underlay/wallEdges.ts";
import { StatusBar } from "../../workbench/StatusBar.tsx";
import { committedPlan } from "../../warnings/useWarnings.ts";
import { wallFaceOptions } from "./mode.ts";

/** An empty Level in a project measured in cm, and the same with an Underlay showing a wall. */
let empty: Project;
let traced: Project;

/** 10 mm per pixel; one dark wall band, rows 20 to 43 (plan y 200 to 440), the full width. */
function wallImage(): PixelGrid {
  const width = 100;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 20; y < 44; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 80;
    }
  return { width, height: width, data };
}

async function newProject(): Promise<Project> {
  const project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  project.setPlan({ ...project.plan, preferences: { ...project.plan.preferences, lengthUnit: "cm" } });
  return project;
}

beforeAll(async () => {
  empty = await newProject();
  traced = await newProject();
  traced.setPlan({
    ...traced.plan,
    underlays: [
      {
        levelId: traced.plan.levels[0]!.id,
        file: "ground.png",
        calibration: { pointA: { x: 0, y: 0 }, pointB: { x: 100, y: 0 }, realLengthMm: 1000 },
        offset: { x: 0, y: 0 },
        opacity: 0.85,
      },
    ],
  });
  rememberImagePixels(traced, "ground.png", wallImage());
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

function open(project: Project) {
  state().closeProject();
  state().openProject(project);
  // 0.1 px per mm with the origin at the top left: client (100, 50) is plan (1000, 500).
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
  state().setTool("wallFace");
}

beforeEach(() => {
  wallFaceOptions.setState({ mode: "pair", preset: null });
  open(empty);
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number) => ({ button: 0, pointerId: 1, clientX: x / 10, clientY: y / 10 });
const move = (x: number, y: number) => fireEvent.pointerMove(canvas(), at(x, y));
/** Move to a plan point and click there. */
const click = (x: number, y: number) => {
  move(x, y);
  fireEvent.pointerDown(canvas(), at(x, y));
  fireEvent.pointerUp(canvas(), at(x, y));
};
/** The committed faces: what is drawn after the last finished gesture, not the preview of the next face. */
const committed = () => committedPlan(state())!;
const faces = () => committed().wallFaces.map((f) => [f.a.x, f.a.y, f.b.x, f.b.y]);
const pairedWalls = () => committed().walls.filter((w) => w.faceIds.length === 2);

describe("Wall face tool, wall pair mode", () => {
  it("is the default, shows which mode in the status bar, and W toggles it", async () => {
    render(<Editor />);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Wall pair:");
    await userEvent.keyboard("w");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Single face:");
    expect(screen.getByRole("button", { name: "Single face" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("w");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Wall pair:");
    expect(state().tool).toBe("wallFace");
  });

  it("places the partner at a thickness preset and adds both faces as one undo step and one Wall", () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    expect(faces()).toEqual([]); // the face is previewed, not committed
    expect(state().plan!.wallFaces).toHaveLength(1);
    click(2000, 255);

    expect(faces()).toEqual([
      [0, 0, 4000, 0],
      [0, 250, 4000, 250],
    ]);
    expect(pairedWalls()).toHaveLength(1);
    expect(pairedWalls()[0]!.thicknessMm).toBe(250);
    act(() => state().undo());
    expect(faces()).toEqual([]);
  });

  it("places the partner on the side of the face the cursor is on", () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    click(2000, -255);
    expect(faces()[1]).toEqual([0, -250, 4000, -250]);
  });

  it("shows the Wall and its thickness live while the partner follows the cursor", async () => {
    const { container } = render(<Editor />);
    click(0, 0);
    click(4000, 0);
    await userEvent.keyboard("24cm");
    move(2000, 700);

    expect(container.querySelector("[data-wall]")).not.toBeNull();
    expect(screen.getByText("24 cm")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Snap" })).toHaveTextContent("Typed thickness");
    expect(state().history!.gestureBase).not.toBeNull();
  });

  it("places the partner at a typed thickness on Enter", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    move(2000, 600);
    await userEvent.keyboard("24cm{Enter}");

    expect(faces()).toEqual([
      [0, 0, 4000, 0],
      [0, 240, 4000, 240],
    ]);
    expect(pairedWalls()).toHaveLength(1);
  });

  it("reads a typed thickness in the project unit when it has none", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    move(2000, 600);
    await userEvent.keyboard("24{Enter}");
    expect(faces()[1]).toEqual([0, 240, 4000, 240]);
  });

  it("refuses a typed thickness that is no Wall and keeps drawing", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    move(2000, 600);
    await userEvent.keyboard("90cm{Enter}");
    expect(faces()).toEqual([]);
    expect(screen.getByText("90cm is not a thickness between 5 and 70 cm")).toBeInTheDocument();
  });

  it("places the partner from a preset on the options bar", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    move(2000, 900);
    await userEvent.click(screen.getByRole("button", { name: "38 cm" }));
    expect(screen.getByRole("button", { name: "38 cm" })).toHaveAttribute("aria-pressed", "true");
    click(2000, 900);

    expect(faces()[1]).toEqual([0, 380, 4000, 380]);
  });

  it("snaps the partner to the wall's edge in the image", () => {
    open(traced);
    render(<Editor />);
    // The wall's near edge is at y = 200 and its far edge at y = 440; 450 is also near a preset.
    click(100, 200);
    click(900, 200);
    move(500, 450);
    expect(screen.getByRole("status", { name: "Snap" })).toHaveTextContent("Image edge");
    click(500, 450);

    expect(faces()[1]).toEqual([100, 440, 900, 440]);
    expect(pairedWalls()[0]!.thicknessMm).toBe(240);
  });

  it("keeps a single face on Enter and carries on from its end", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    await userEvent.keyboard("{Enter}");

    expect(faces()).toEqual([[0, 0, 4000, 0]]);
    expect(pairedWalls()).toHaveLength(0);
    click(4000, 3000);
    click(3745, 1500);
    expect(faces()[1]).toEqual([4000, 0, 4000, 3000]);
  });

  it("says why a click far from the face adds nothing", () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    click(2000, 30);
    expect(faces()).toEqual([]);
    expect(screen.getByText(/No partner at this distance/)).toBeInTheDocument();
  });

  it("chains: the next face starts where the last ended and the partners meet at the corner", () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    click(2000, 255);
    click(4000, 3000);
    click(3755, 1500);

    expect(faces()).toHaveLength(4);
    expect(faces()).toEqual(
      expect.arrayContaining([
        [0, 0, 4000, 0],
        [0, 250, 3750, 250],
        [4000, 0, 4000, 3000],
        [3750, 250, 3750, 3000],
      ]),
    );
    expect(pairedWalls()).toHaveLength(2);

    // The second pair is one undo step: back to the first pair, untrimmed.
    act(() => state().undo());
    expect(faces()).toEqual([
      [0, 0, 4000, 0],
      [0, 250, 4000, 250],
    ]);
  });

  it("trims the chained partners at the corner however often the partner moves before it is set", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    click(2000, 255);
    click(4000, 3000);
    // Each move previews the pair again; the trim must not depend on how many there were.
    move(3700, 1500);
    move(3760, 1500);
    await userEvent.keyboard("25cm{Enter}");

    expect(faces()).toEqual(
      expect.arrayContaining([
        [0, 250, 3750, 250],
        [3750, 250, 3750, 3000],
      ]),
    );
    expect(faces()).toHaveLength(4);
  });

  it("stops the chain with Esc, then disarms the tool", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    click(2000, 255);
    expect(state().history!.gestureBase).toBeNull();
    move(4000, 3000);
    await userEvent.keyboard("{Escape}");
    expect(faces()).toHaveLength(2);
    expect(state().tool).toBe("wallFace");

    click(500, 5000); // starts a new face, not a continuation
    click(500, 7000);
    click(745, 6000);
    expect(faces()[2]).toEqual([500, 5000, 500, 7000]);
    expect(faces()).toHaveLength(4);

    await userEvent.keyboard("{Escape}{Escape}");
    expect(state().tool).toBe("select");
  });

  it("drops a face that has no partner yet on Esc", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    move(2000, 255);
    await userEvent.keyboard("{Escape}");
    expect(faces()).toEqual([]);
    expect(state().history!.gestureBase).toBeNull();
    expect(state().canUndo).toBe(false);
  });

  it("steps back from the partner to the face with Backspace", async () => {
    render(<Editor />);
    click(0, 0);
    click(4000, 0);
    await userEvent.keyboard("{Backspace}");
    click(6000, 0);
    click(2000, 255);
    expect(faces()[0]).toEqual([0, 0, 6000, 0]);
  });
});
