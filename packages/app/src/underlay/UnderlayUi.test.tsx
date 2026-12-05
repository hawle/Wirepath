import { applyEdit, createMemoryFolder, createProject, type Plan, type Project } from "@wirepath/engine";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { sessionStore } from "../session/store.ts";
import { openMilestone1Sample } from "../test/milestone1Sample.ts";
import { activateWarning } from "../warnings/activate.ts";
import { entriesOf } from "../warnings/useWarnings.ts";
import { WarningMarkers } from "../warnings/WarningMarkers.tsx";
import { CalibrateCard } from "./CalibrateCard.tsx";
import { underlayStore } from "./underlayStore.ts";
import { UnderlaySection } from "./UnderlaySection.tsx";

let sample: Project;
beforeAll(async () => {
  sample = await openMilestone1Sample();
  // jsdom decodes no images: an object URL and an Image that "loads" 800 × 595 pixels stand in.
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:test", revokeObjectURL: () => {} }));
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 800;
      naturalHeight = 595;
      onload: (() => void) | null = null;
      set src(_: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(
        private callback: (entries: { contentRect: { width: number; height: number } }[]) => void,
      ) {}
      observe() {
        this.callback([{ contentRect: { width: 1000, height: 800 } }]);
      }
      disconnect() {}
    },
  );
});

const state = () => sessionStore.getState();
const plan = (): Plan => state().plan!;
const underlay = () => plan().underlays[0]!;

beforeEach(() => {
  state().closeProject();
  underlayStore.getState().setPending(null);
  underlayStore.getState().setTarget("calibration");
  underlayStore.getState().setMoveImage(false);
  state().openProject(sample);
});

describe("Underlay inspector section", () => {
  it("shows the image, its scale and, once there is one, the check measurement", () => {
    render(<UnderlaySection />);
    const panel = screen.getByRole("region", { name: "Underlay" });
    expect(panel).toHaveTextContent("floorplan.jpg");
    expect(panel).toHaveTextContent("1 m = 42.9 px");
    expect(panel).not.toHaveTextContent("off");
  });

  it("changes the opacity as one undo step", () => {
    render(<UnderlaySection />);
    const slider = screen.getByRole("slider", { hidden: true }); // Base UI hides the thumb until it is measured, which jsdom never does;
    fireEvent.change(slider, { target: { value: "30" } });
    fireEvent.change(slider, { target: { value: "20" } });
    fireEvent.blur(slider);

    expect(underlay().opacity).toBe(0.2);
    act(() => state().undo());
    expect(underlay().opacity).toBe(0.5);
  });

  it("unlocks the image with Move image", async () => {
    render(<UnderlaySection />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Move image" }));
    expect(underlayStore.getState().moveImage).toBe(true);
  });

  it("removes the image, undoably, and then offers to load one", async () => {
    render(<UnderlaySection />);
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(plan().underlays).toEqual([]);
    expect(plan().wallFaces.length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Load image" })).toBeInTheDocument();

    act(() => state().undo());
    expect(plan().underlays).toHaveLength(1);
  });

  it("arms Calibrate", async () => {
    render(<UnderlaySection />);
    await userEvent.click(screen.getByRole("button", { name: "Calibrate" }));
    expect(state().tool).toBe("calibrate");
  });

  it("loads a chosen image as an uncalibrated one on a Level without an image", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    project.addLevel({ name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 });
    state().closeProject();
    state().openProject(project);
    render(<UnderlaySection />);

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const chosen = { name: "ground.png", arrayBuffer: async () => png.buffer } as unknown as File;
    fireEvent.change(screen.getByLabelText("Floor plan image"), { target: { files: [chosen] } });

    await waitFor(() => expect(underlayStore.getState().pending?.name).toBe("ground.png"));
    expect(state().tool).toBe("calibrate");
    expect(await screen.findByText(/not calibrated yet/)).toBeInTheDocument();
  });

  it("says so when the chosen file is not an image", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });
    project.addLevel({ name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 });
    state().closeProject();
    state().openProject(project);
    render(<UnderlaySection />);

    const text = {
      name: "notes.png",
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    } as unknown as File;
    fireEvent.change(screen.getByLabelText("Floor plan image"), { target: { files: [text] } });

    expect(await screen.findByRole("alert")).toHaveTextContent("not a PNG, JPEG or WebP");
  });
});

describe("Calibrate card", () => {
  const drawn = { a: { x: 148, y: 165 }, b: { x: 778, y: 165 } };

  it("recalibrating a traced plan asks whether to scale it, and scales it", async () => {
    act(() => state().setTool("calibrate"));
    underlayStore.getState().setDraft("calibration", drawn);
    render(<CalibrateCard />);

    await userEvent.type(screen.getByLabelText("A to B is"), "7.35 m");
    await userEvent.click(screen.getByRole("button", { name: "Calibrate" }));
    expect(screen.getByText("The plan is already traced on this image.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Scale plan with image" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Recalibrate" }));

    expect(underlay().calibration.realLengthMm).toBe(7350);
    const face = sample.plan.wallFaces.find((f) => f.id === "wall-face-1")!;
    expect(plan().wallFaces.find((f) => f.id === "wall-face-1")!.b.x).toBe(Math.round(face.b.x / 2));
  });

  it("'Keep plan, move image' leaves the plan alone", async () => {
    act(() => state().setTool("calibrate"));
    underlayStore.getState().setDraft("calibration", drawn);
    render(<CalibrateCard />);

    await userEvent.type(screen.getByLabelText("A to B is"), "7350");
    await userEvent.click(screen.getByRole("button", { name: "Calibrate" }));
    await userEvent.click(screen.getByRole("radio", { name: "Keep plan, move image" }));
    await userEvent.click(screen.getByRole("button", { name: "Recalibrate" }));

    expect(plan().wallFaces).toBe(sample.plan.wallFaces);
    expect(underlay().calibration.realLengthMm).toBe(7350);
  });

  it("measures a second edge and reports how far off it is; beyond 2% it is a Warning", async () => {
    act(() => state().setTool("calibrate"));
    underlayStore.getState().setTarget("check");
    // 100 px, which the image reads as 2333 mm.
    underlayStore.getState().setDraft("check", { a: { x: 50, y: 20 }, b: { x: 50, y: 120 } });
    render(<CalibrateCard />);
    // 100 px at 23.33 mm per pixel.
    expect(screen.getByText("Measured").nextSibling).toHaveTextContent("2333 mm");

    await userEvent.type(screen.getByLabelText("Real length"), "2200");
    expect(screen.getByText(/6\.1 % off, over 2 %/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Set check" }));

    expect(underlay().checkMeasurement?.realLengthMm).toBe(2200);
    expect(entriesOf(plan()).map((e) => e.warning.ruleId)).toContain("check-measurement-off");
    expect(screen.getByText(/6\.1 % off, over 2 %/)).toBeInTheDocument();
  });

  it("offers to load an image first when the Level has none", () => {
    const bare = applyEdit(sample.plan, { type: "removeUnderlay", levelId: "level-1" });
    act(() => state().commitPlan(bare));
    render(<CalibrateCard />);
    expect(screen.getByText("Load a floor plan image first, then calibrate it.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load image" })).toBeInTheDocument();
  });
});

describe("Calibrate on the canvas", () => {
  const surface = (container: HTMLElement) => container.querySelector("[data-calibrate-surface]")!;

  it("draws an edge by dragging, with a loupe while the pointer is down", async () => {
    act(() => state().setTool("calibrate"));
    const { container } = render(<PlanCanvas />);
    await waitFor(() => expect(surface(container)).not.toBeNull());

    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 1, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(surface(container), { pointerId: 1, clientX: 500, clientY: 400 });
    expect(container.querySelector("[data-loupe]")).not.toBeNull();
    fireEvent.pointerUp(surface(container), { pointerId: 1, clientX: 500, clientY: 400 });

    const edge = underlayStore.getState().draft.calibration!;
    expect(edge.a.y).toBe(edge.b.y);
    expect(edge.b.x).toBeGreaterThan(edge.a.x);
    expect(Number.isInteger(edge.a.x) && Number.isInteger(edge.b.x)).toBe(true);
    expect(container.querySelector("[data-loupe]")).toBeNull();
  });

  it("a click without a drag draws no edge, and a point that is already there can be dragged", async () => {
    act(() => state().setTool("calibrate"));
    const { container } = render(<PlanCanvas />);
    await waitFor(() => expect(surface(container)).not.toBeNull());

    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 1, clientX: 300, clientY: 400 });
    fireEvent.pointerUp(surface(container), { pointerId: 1, clientX: 300, clientY: 400 });
    expect(underlayStore.getState().draft.calibration).toBeNull();

    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 2, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(surface(container), { pointerId: 2, clientX: 500, clientY: 400 });
    fireEvent.pointerUp(surface(container), { pointerId: 2, clientX: 500, clientY: 400 });
    const first = underlayStore.getState().draft.calibration!;

    // Grab B again and pull it down.
    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 3, clientX: 502, clientY: 401 });
    fireEvent.pointerMove(surface(container), { pointerId: 3, clientX: 500, clientY: 480 });
    fireEvent.pointerUp(surface(container), { pointerId: 3, clientX: 500, clientY: 480 });
    const moved = underlayStore.getState().draft.calibration!;
    expect(moved.a).toEqual(first.a);
    expect(moved.b.y).toBeGreaterThan(first.b.y);
  });

  it("moves the image by dragging it while Move image is on, as one undo step; locked otherwise", async () => {
    const { container } = render(<PlanCanvas />);
    const image = await waitFor(() => {
      const el = container.querySelector("image[data-underlay]");
      expect(el).not.toBeNull();
      return el!;
    });
    const before = underlay().offset;
    const scale = state().view.scale;

    // Locked: a drag does nothing.
    fireEvent.pointerDown(image, { button: 0, pointerId: 1, clientX: 400, clientY: 400 });
    fireEvent.pointerMove(image, { pointerId: 1, clientX: 450, clientY: 400 });
    fireEvent.pointerUp(image, { pointerId: 1, clientX: 450, clientY: 400 });
    expect(underlay().offset).toEqual(before);

    act(() => underlayStore.getState().setMoveImage(true));
    fireEvent.pointerDown(image, { button: 0, pointerId: 2, clientX: 400, clientY: 400 });
    fireEvent.pointerMove(image, { pointerId: 2, clientX: 430, clientY: 400 });
    fireEvent.pointerMove(image, { pointerId: 2, clientX: 450, clientY: 420 });
    fireEvent.pointerUp(image, { pointerId: 2, clientX: 450, clientY: 420 });

    expect(underlay().offset).toEqual({
      x: Math.round(before.x + 50 / scale),
      y: Math.round(before.y + 20 / scale),
    });
    expect(underlay().calibration).toEqual(sample.plan.underlays[0]!.calibration);
    act(() => state().undo());
    expect(underlay().offset).toEqual(before);
  });

  it("drops an edge that was not applied when the tool is left", async () => {
    act(() => state().setTool("calibrate"));
    const { container } = render(<PlanCanvas />);
    await waitFor(() => expect(surface(container)).not.toBeNull());
    fireEvent.pointerDown(surface(container), { button: 0, pointerId: 1, clientX: 300, clientY: 400 });
    fireEvent.pointerMove(surface(container), { pointerId: 1, clientX: 500, clientY: 400 });
    fireEvent.pointerUp(surface(container), { pointerId: 1, clientX: 500, clientY: 400 });
    expect(underlayStore.getState().draft.calibration).not.toBeNull();

    act(() => state().setTool("select"));

    expect(underlayStore.getState().draft.calibration).toBeNull();
    expect(container.querySelector("[data-calibrate-surface]")).toBeNull();
  });

  it("draws the Level's image beneath the plan, locked", async () => {
    const { container } = render(<PlanCanvas />);
    const image = await waitFor(() => {
      const el = container.querySelector("image[data-underlay]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(image).toHaveAttribute("opacity", "0.5");
    expect(image).toHaveClass(/locked/);
  });
});

describe("check measurement Warning in the UI", () => {
  const off = (): Plan =>
    applyEdit(sample.plan, {
      type: "setCheckMeasurement",
      levelId: "level-1",
      measurement: { pointA: { x: 50, y: 20 }, pointB: { x: 50, y: 120 }, realLengthMm: 2200 },
    });

  it("is marked on the check edge, in the Level and mode it belongs to", () => {
    const warned = off();
    // The sample also has its unpaired Wall face stretches; this is about the check measurement.
    const entries = entriesOf(warned).filter((e) => e.warning.ruleId === "check-measurement-off");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      levelId: "level-1",
      mode: "floor",
      text: "Check measurement is 6.1 % off",
    });

    const { container } = render(
      <svg>
        <WarningMarkers plan={warned} entries={entries} levelId="level-1" mode="floor" scale={0.1} />
      </svg>,
    );
    const marker = container.querySelector('[data-warning="check-measurement-off"] line')!;
    expect(marker).not.toBeNull();
    // Pixel (50, 20) of the sample image: offset -3453 / -3850 plus 23.33 mm per pixel.
    expect(Number(marker.getAttribute("x1"))).toBeCloseTo(-3453 + 50 * 23.333, 0);
    expect(Number(marker.getAttribute("y1"))).toBeCloseTo(-3850 + 20 * 23.333, 0);
  });

  it("opens Calibrate on the check measurement when its row is clicked", () => {
    act(() => state().commitPlan(off()));
    const entry = entriesOf(plan()).find((e) => e.warning.ruleId === "check-measurement-off")!;

    act(() => activateWarning(entry, sessionStore));

    expect(state().tool).toBe("calibrate");
    expect(underlayStore.getState().target).toBe("check");
  });

  it("shows in the Underlay section", () => {
    act(() => state().commitPlan(off()));
    render(<UnderlaySection />);
    expect(
      within(screen.getByRole("region", { name: "Underlay" })).getByText("6.1 % off"),
    ).toBeInTheDocument();
  });
});

describe("Alignment point", () => {
  /** The sample plus an upper Level with a copy of the ground Level's image; the upper Level is active. */
  function withUpperLevel() {
    act(() => state().addLevelAbove());
    const upper = state().activeLevelId!;
    act(() => {
      state().applyEdit({
        type: "setUnderlay",
        underlay: { ...underlay(), levelId: upper, offset: { x: 500, y: 0 } },
      });
    });
    return upper;
  }
  const align = () => screen.queryByRole("button", { name: "Align to ground Level" });

  it("has no Align button on the ground Level", () => {
    render(<UnderlaySection />);
    expect(align()).toBeNull();
    expect(screen.getByRole("button", { name: "Set alignment point" })).toBeInTheDocument();
  });

  it("disables Align with the reason while either image has no point", () => {
    withUpperLevel();
    render(<UnderlaySection />);
    expect(align()).toBeDisabled();
    expect(screen.getByText("Set an Alignment point on this Level's image first.")).toBeInTheDocument();

    act(() => {
      state().applyEdit({
        type: "setAlignmentPoint",
        levelId: state().activeLevelId!,
        point: { x: 10, y: 10 },
      });
    });
    expect(align()).toBeDisabled();
    expect(screen.getByText("Set an Alignment point on the ground Level's image first.")).toBeInTheDocument();
  });

  it("sets, clears and aligns, each undoable, and the faces stay put", async () => {
    const upper = withUpperLevel();
    act(() => {
      state().applyEdit({ type: "setAlignmentPoint", levelId: "level-1", point: { x: 100, y: 100 } });
    });
    const { container } = render(
      <>
        <UnderlaySection />
        <PlanCanvas />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Set alignment point" }));
    expect(underlayStore.getState().aligning).toBe(true);
    const surface = await waitFor(() => {
      const el = container.querySelector("[data-alignment-surface]");
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 300, clientY: 400 });
    expect(container.querySelector("[data-loupe]")).not.toBeNull();
    fireEvent.pointerDown(surface, { button: 0, pointerId: 1, clientX: 300, clientY: 400 });

    const upperUnderlay = () => plan().underlays.find((u) => u.levelId === upper)!;
    expect(upperUnderlay().alignmentPoint).toBeDefined();
    expect(underlayStore.getState().aligning).toBe(false);
    expect(container.querySelector("[data-alignment-marker]")).not.toBeNull();
    expect(align()).toBeEnabled();

    const facesBefore = plan().wallFaces;
    const offsetBefore = upperUnderlay().offset;
    await userEvent.click(align()!);
    expect(upperUnderlay().offset).not.toEqual(offsetBefore);
    expect(plan().wallFaces).toBe(facesBefore);
    act(() => state().undo());
    expect(upperUnderlay().offset).toEqual(offsetBefore);

    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(upperUnderlay().alignmentPoint).toBeUndefined();
    act(() => state().undo());
    expect(upperUnderlay().alignmentPoint).toBeDefined();
  });

  it("cancels the pick when another tool is armed", () => {
    withUpperLevel();
    act(() => underlayStore.getState().setAligning(true));
    act(() => state().setTool("calibrate"));
    expect(underlayStore.getState().aligning).toBe(false);
  });

  it("cancels the pick with Escape", async () => {
    render(<PlanCanvas />);
    act(() => underlayStore.getState().setAligning(true));
    await userEvent.keyboard("{Escape}");
    expect(underlayStore.getState().aligning).toBe(false);
  });
});
