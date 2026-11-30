import { createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import {
  HISTORY_CAP,
  beginGesture,
  canRedo,
  canUndo,
  cancelGesture,
  commit,
  createHistory,
  endGesture,
  previewGesture,
  redo,
  undo,
} from "./history.ts";

let base: Plan;
beforeAll(async () => {
  base = (await createProject(createMemoryFolder(), { name: "Base" })).plan;
});

/** A distinct Plan value per name; the history only cares about identity of values. */
const named = (name: string): Plan => ({ ...base, name });

describe("history", () => {
  it("starts with nothing to undo or redo", () => {
    const h = createHistory(named("a"));
    expect(h.present.name).toBe("a");
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it("undoes and redoes one committed edit", () => {
    let h = createHistory(named("a"));
    h = commit(h, named("b"));
    expect(h.present.name).toBe("b");
    h = undo(h);
    expect(h.present.name).toBe("a");
    expect(canRedo(h)).toBe(true);
    h = redo(h);
    expect(h.present.name).toBe("b");
    expect(canRedo(h)).toBe(false);
  });

  it("does nothing when there is nothing to undo or redo", () => {
    const h = createHistory(named("a"));
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it("clears redo when a new edit is committed", () => {
    let h = createHistory(named("a"));
    h = commit(h, named("b"));
    h = commit(h, named("c"));
    h = undo(h);
    expect(canRedo(h)).toBe(true);
    h = commit(h, named("d"));
    expect(canRedo(h)).toBe(false);
    expect(h.present.name).toBe("d");
    h = undo(h);
    expect(h.present.name).toBe("b");
  });

  it("records no step for an edit that changes nothing", () => {
    const a = named("a");
    const h = commit(createHistory(a), a);
    expect(canUndo(h)).toBe(false);
  });

  describe("cap", () => {
    it("keeps at most 200 steps and drops the oldest", () => {
      expect(HISTORY_CAP).toBe(200);
      let h = createHistory(named("0"));
      for (let i = 1; i <= 250; i++) h = commit(h, named(String(i)));
      let steps = 0;
      while (canUndo(h)) {
        h = undo(h);
        steps++;
      }
      expect(steps).toBe(200);
      expect(h.present.name).toBe("50");
    });

    it("allows exactly 200 steps without dropping any", () => {
      let h = createHistory(named("0"));
      for (let i = 1; i <= 200; i++) h = commit(h, named(String(i)));
      while (canUndo(h)) h = undo(h);
      expect(h.present.name).toBe("0");
    });
  });

  describe("gestures", () => {
    it("makes one undo step out of a whole gesture", () => {
      let h = createHistory(named("a"));
      h = beginGesture(h);
      h = previewGesture(h, named("b1"));
      h = previewGesture(h, named("b2"));
      h = previewGesture(h, named("b3"));
      expect(h.present.name).toBe("b3");
      h = endGesture(h);
      expect(h.present.name).toBe("b3");
      h = undo(h);
      expect(h.present.name).toBe("a");
      expect(canUndo(h)).toBe(false);
    });

    it("leaves no step when the gesture is cancelled, and restores the plan", () => {
      let h = createHistory(named("a"));
      h = beginGesture(h);
      h = previewGesture(h, named("b"));
      h = cancelGesture(h);
      expect(h.present.name).toBe("a");
      expect(canUndo(h)).toBe(false);
    });

    it("leaves no step when the gesture ends where it began", () => {
      const a = named("a");
      let h = createHistory(a);
      h = beginGesture(h);
      h = previewGesture(h, named("b"));
      h = previewGesture(h, a);
      h = endGesture(h);
      expect(canUndo(h)).toBe(false);
    });

    it("keeps redo while previewing and clears it when the gesture ends with a change", () => {
      let h = createHistory(named("a"));
      h = commit(h, named("b"));
      h = undo(h);
      h = beginGesture(h);
      h = previewGesture(h, named("c"));
      expect(canRedo(h)).toBe(true);
      h = endGesture(h);
      expect(canRedo(h)).toBe(false);
    });

    it("ignores undo and redo while a gesture is open", () => {
      let h = createHistory(named("a"));
      h = commit(h, named("b"));
      h = beginGesture(h);
      h = previewGesture(h, named("c"));
      expect(undo(h)).toBe(h);
      expect(redo(h)).toBe(h);
    });

    it("ignores a preview, end or cancel with no open gesture", () => {
      const h = createHistory(named("a"));
      expect(previewGesture(h, named("b"))).toBe(h);
      expect(endGesture(h)).toBe(h);
      expect(cancelGesture(h)).toBe(h);
    });

    it("starts a second gesture only after the first has ended", () => {
      let h = createHistory(named("a"));
      h = beginGesture(h);
      h = previewGesture(h, named("b"));
      expect(beginGesture(h)).toBe(h);
    });
  });

  describe("ID counters", () => {
    const withCounter = (n: number): Plan => ({ ...base, counters: { "wall-face": n } });

    it("never go back when an edit is undone", () => {
      let h = createHistory(withCounter(3));
      h = commit(h, withCounter(4));
      h = undo(h);
      expect(h.present.counters["wall-face"]).toBe(4);
    });

    it("never go back when an edit is redone after more counting", () => {
      let h = createHistory(withCounter(3));
      h = commit(h, withCounter(4));
      h = commit(h, { ...withCounter(5), name: "later" });
      h = undo(h);
      h = undo(h);
      expect(h.present.counters["wall-face"]).toBe(5);
      h = redo(h);
      expect(h.present.counters["wall-face"]).toBe(5);
    });

    it("keep types that only the current plan has counted", () => {
      let h = createHistory({ ...base, counters: {} });
      h = commit(h, { ...base, counters: { device: 2 } });
      h = undo(h);
      expect(h.present.counters).toEqual({ device: 2 });
    });
  });
});
