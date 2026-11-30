import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, fireEvent, render } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { useGlobalKeys } from "./useGlobalKeys.ts";

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();

function Harness() {
  useGlobalKeys();
  return <input aria-label="field" />;
}

beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().setViewport({ width: 1000, height: 800 });
  render(<Harness />);
});

const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.body, { key, ...init });

describe("global keys", () => {
  it("arms the tool of a key in the current mode", () => {
    press("w");
    expect(state().tool).toBe("wallFace");
    press("o");
    expect(state().tool).toBe("opening");
    act(() => state().setMode("attic"));
    press("e");
    expect(state().tool).toBe("eave");
  });

  it("ignores a tool key that the mode does not have", () => {
    act(() => state().setMode("attic"));
    press("w");
    expect(state().tool).toBe("select");
  });

  it("does not arm a tool when a modifier is held", () => {
    press("c", { metaKey: true });
    expect(state().tool).toBe("select");
  });

  it("undoes and redoes with Command Z and Command Shift Z", () => {
    act(() => state().commitPlan({ ...sample.plan, name: "Edited" }));
    press("z", { metaKey: true });
    expect(state().plan?.name).toBe("Sample house");
    press("Z", { metaKey: true, shiftKey: true });
    expect(state().plan?.name).toBe("Edited");
  });

  it("zooms with + and − and fits with 0", () => {
    const fitted = state().view;
    press("+", { shiftKey: true });
    expect(state().view.scale).toBeGreaterThan(fitted.scale);
    press("-");
    press("-");
    expect(state().view.scale).toBeLessThan(fitted.scale);
    press("0");
    expect(state().view).toEqual(fitted);
  });

  it("moves between Levels and the attic with PageUp and PageDown", () => {
    press("PageUp");
    expect(state().mode).toBe("attic");
    press("PageDown");
    expect(state().mode).toBe("floor");
  });

  it("disarms the tool on Escape", () => {
    press("r");
    press("Escape");
    expect(state().tool).toBe("select");
  });

  it("opens the shortcut sheet with ? and closes it with ? or Escape", () => {
    press("?", { shiftKey: true });
    expect(state().shortcutsOpen).toBe(true);
    press("?", { shiftKey: true });
    expect(state().shortcutsOpen).toBe(false);
    press("?", { shiftKey: true });
    press("Escape");
    expect(state().shortcutsOpen).toBe(false);
  });

  it("leaves the other keys alone while the sheet is open", () => {
    press("?", { shiftKey: true });
    press("w");
    expect(state().tool).toBe("select");
  });

  it("leaves keys to a text field while typing in it", () => {
    const field = document.querySelector("input")!;
    fireEvent.keyDown(field, { key: "w" });
    expect(state().tool).toBe("select");
  });

  it("pans while Space is held", () => {
    press(" ");
    expect(state().spaceHeld).toBe(true);
    fireEvent.keyUp(document.body, { key: " " });
    expect(state().spaceHeld).toBe(false);
  });

  it("stops the browser's own action only for keys it handles", () => {
    const handled = new KeyboardEvent("keydown", { key: "PageUp", cancelable: true, bubbles: true });
    document.body.dispatchEvent(handled);
    expect(handled.defaultPrevented).toBe(true);
    const unhandled = new KeyboardEvent("keydown", { key: "q", cancelable: true, bubbles: true });
    document.body.dispatchEvent(unhandled);
    expect(unhandled.defaultPrevented).toBe(false);
  });
});
