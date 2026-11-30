import { applyEdit, createMemoryFolder, createProject, type Project } from "@wirepath/engine";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../../keymap/useGlobalKeys.ts";
import { sessionStore } from "../../session/store.ts";
import { rememberImagePixels } from "../../underlay/pixels.ts";
import { StatusBar } from "../../workbench/StatusBar.tsx";
import { openingOptions } from "./state.ts";

/**
 * A 4 m Wall (faces at y = 0 and y = 200) with a door-90 at 3000..3900, and an Underlay (10 mm per
 * pixel, wall line on the y = 0 face) with a gap drawn in the wall from 1500 to 2610 mm.
 */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const plan = applyEdit(
    applyEdit(
      applyEdit(project.plan, {
        type: "addWallFaces",
        levelId: "level-1",
        faces: [
          { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
          { a: { x: 4000, y: 200 }, b: { x: 0, y: 200 } },
        ],
      }),
      {
        type: "addOpening",
        wallFaceId: "wall-face-1",
        openingType: "door-90",
        offsetMm: 3000,
      },
    ),
    {
      type: "setUnderlay",
      underlay: {
        levelId: "level-1",
        file: "plan.png",
        calibration: { pointA: { x: 0, y: 0 }, pointB: { x: 100, y: 0 }, realLengthMm: 1000 },
        offset: { x: 0, y: -200 },
        opacity: 0.85,
      },
    },
  );
  project.setPlan(plan);

  // 400 x 40 pixels: the wall line along rows 19-20, broken from pixel 150 to 260.
  const width = 400;
  const height = 40;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const y of [19, 20])
    for (let x = 0; x < width; x++) if (x < 150 || x > 260) data.set([0, 0, 0, 255], (y * width + x) * 4);
  rememberImagePixels(project, "plan.png", { width, height, data });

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
  sessionStore.setState({ view: { scale: 0.1, x: 0, y: 0 }, needsFit: false });
  openingOptions.getState().setType("door-90");
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });
const at = (x: number, y: number, extra: object = {}) => ({
  button: 0,
  pointerId: 1,
  clientX: x / 10,
  clientY: y / 10,
  ...extra,
});
const move = (x: number, y: number, extra: object = {}) => fireEvent.pointerMove(canvas(), at(x, y, extra));
const down = (x: number, y: number, extra: object = {}) => fireEvent.pointerDown(canvas(), at(x, y, extra));
const up = (x: number, y: number, extra: object = {}) => fireEvent.pointerUp(canvas(), at(x, y, extra));
const click = (x: number, y: number, extra: object = {}) => {
  move(x, y, extra);
  down(x, y, extra);
  up(x, y, extra);
};
const placed = () => state().plan!.openings.find((o) => o.id === "opening-2");
const door = () => state().plan!.openings.find((o) => o.id === "opening-1")!;

describe("jamb snaps while placing", () => {
  beforeEach(() => state().setTool("opening"));

  it("snaps a jamb to the end of the face", () => {
    render(<Editor />);
    // Centred on 480 the door starts at 30, 30 mm from the face start.
    move(480, 30);
    expect(screen.getByLabelText("Snap")).toHaveTextContent("Endpoint");
    click(480, 30);
    expect(placed()).toMatchObject({ offsetMm: 0, widthMm: 900 });
  });

  it("snaps a jamb to another Opening's jamb", () => {
    render(<Editor />);
    // The door would end at 2970, 30 mm short of the jamb at 3000 (and 20 mm off a step).
    move(2520, 30);
    expect(screen.getByLabelText("Snap")).toHaveTextContent("Other jamb");
    click(2520, 30);
    expect(placed()).toMatchObject({ offsetMm: 2100, widthMm: 900 });
  });

  it("snaps a jamb to the edge of a wall gap in the image", () => {
    render(<Editor />);
    // The door would start at 1530; the image shows the wall open from 1500.
    move(1980, 30);
    expect(screen.getByLabelText("Snap")).toHaveTextContent("Wall gap");
    click(1980, 30);
    expect(placed()).toMatchObject({ offsetMm: 1500 });
  });

  it("snaps to 5 cm steps", () => {
    render(<Editor />);
    move(722, 30);
    expect(screen.getByLabelText("Snap")).toHaveTextContent("5 cm step");
    click(722, 30);
    expect(placed()).toMatchObject({ offsetMm: 250 });
  });

  it("snaps the end a drag sets, and draws the snap on the canvas", () => {
    const { container } = render(<Editor />);
    move(250, 30);
    down(250, 30);
    move(1480, 30);
    // The dragged jamb is 20 mm from the wall gap at 1500.
    expect(container.querySelector("[data-snap='gap']")).not.toBeNull();
    up(1480, 30);
    expect(placed()).toMatchObject({ offsetMm: 250, widthMm: 1250 });
  });

  it("does not snap while Alt is held", () => {
    render(<Editor />);
    const alt = { altKey: true };
    move(1980, 30, alt);
    expect(screen.getByLabelText("Snap")).toHaveTextContent("Snapping off");
    click(1980, 30, alt);
    expect(placed()).toMatchObject({ offsetMm: 1530 });
  });
});

describe("jamb snaps while sliding and resizing", () => {
  beforeEach(() => state().setTool("select"));

  it("snaps a slid Opening's jamb to the wall gap", () => {
    render(<Editor />);
    down(3450, 100);
    // Taken 450 in from its start; at 3070 the door starts at 2620, 10 mm from the gap's edge.
    move(3070, 100);
    up(3070, 100);
    expect(door().offsetMm).toBe(2610);
  });

  it("slides freely with Alt", () => {
    render(<Editor />);
    down(3450, 100);
    move(3070, 100, { altKey: true });
    up(3070, 100, { altKey: true });
    expect(door().offsetMm).toBe(2620);
  });

  it("snaps a dragged jamb handle to the end of the face", () => {
    render(<Editor />);
    down(3450, 100);
    up(3450, 100);
    // The end jamb at 3900; dragged to 3955 it lands on the face end at 4000.
    down(3900, 0);
    move(3955, 0);
    up(3955, 0);
    expect(door()).toMatchObject({ offsetMm: 3000, widthMm: 1000 });
  });
});
