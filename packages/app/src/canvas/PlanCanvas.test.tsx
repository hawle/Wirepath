import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../session/store.ts";
import { PlanCanvas } from "./PlanCanvas.tsx";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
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

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
});

const canvas = () => screen.getByRole("img", { name: "Ground floor plan" });

describe("plan canvas", () => {
  it("draws the plan fitted to the canvas size", () => {
    render(<PlanCanvas />);
    expect(state().viewport).toEqual({ width: 1000, height: 800 });
    expect(state().needsFit).toBe(false);
    expect(screen.getByText("Kitchen and dining")).toBeInTheDocument();
  });

  it("zooms with the wheel about the pointer", () => {
    render(<PlanCanvas />);
    const before = state().view;
    fireEvent.wheel(canvas(), { deltaY: -100, clientX: 0, clientY: 0 });
    expect(state().view.scale).toBeGreaterThan(before.scale);
    fireEvent.wheel(canvas(), { deltaY: 100, clientX: 0, clientY: 0 });
    expect(state().view.scale).toBeCloseTo(before.scale);
  });

  it("pans by dragging while the Pan tool is armed", () => {
    render(<PlanCanvas />);
    act(() => state().setTool("pan"));
    const before = state().view;
    fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas(), { pointerId: 1, clientX: 130, clientY: 90 });
    fireEvent.pointerUp(canvas(), { pointerId: 1, clientX: 130, clientY: 90 });
    expect(state().view.x).toBe(before.x + 30);
    expect(state().view.y).toBe(before.y - 10);
    // after the drag has ended, moving does nothing
    fireEvent.pointerMove(canvas(), { pointerId: 1, clientX: 400, clientY: 400 });
    expect(state().view.x).toBe(before.x + 30);
  });

  it("pans by dragging while Space is held", () => {
    render(<PlanCanvas />);
    act(() => state().setSpaceHeld(true));
    const before = state().view;
    fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(canvas(), { pointerId: 1, clientX: 20, clientY: 0 });
    expect(state().view.x).toBe(before.x + 20);
  });

  it("does not pan by dragging with the Select tool", () => {
    render(<PlanCanvas />);
    const before = state().view;
    fireEvent.pointerDown(canvas(), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(canvas(), { pointerId: 1, clientX: 20, clientY: 0 });
    expect(state().view).toEqual(before);
  });

  it("zooms and fits with the control at the bottom right", async () => {
    render(<PlanCanvas />);
    const fitted = state().view;
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(state().view.scale).toBeGreaterThan(fitted.scale);
    await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(state().view.scale).toBeLessThan(fitted.scale);
    await userEvent.click(screen.getByRole("button", { name: "Fit the plan" }));
    expect(state().view).toEqual(fitted);
  });

  it("shows the zoom as a percentage", () => {
    render(<PlanCanvas />);
    expect(screen.getByTestId("zoom-percent")).toHaveTextContent(/^\d+%$/);
  });

  it("switches between floor and attic", async () => {
    render(<PlanCanvas />);
    expect(screen.getByRole("button", { name: "Floor" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Attic" }));
    expect(state().mode).toBe("attic");
    expect(screen.getByRole("button", { name: "Attic" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Kitchen and dining")).not.toBeInTheDocument();
  });

  it("shows an empty canvas for an empty project", async () => {
    const { createProject } = await import("@wirepath/engine");
    const empty = await createProject(createMemoryFolder(), { name: "Empty" });
    empty.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
    state().openProject(empty);
    const { container } = render(<PlanCanvas />);
    expect(container.querySelector("[data-face]")).toBeNull();
    expect(container.querySelector("[data-room]")).toBeNull();
  });
});
