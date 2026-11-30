import { describe, expect, it } from "vitest";
import {
  MAX_SCALE,
  MIN_SCALE,
  fitView,
  panBy,
  planToScreen,
  revealPoint,
  screenToPlan,
  zoomAt,
  zoomPercent,
  type View,
} from "./matrix.ts";

const view: View = { scale: 0.1, x: 40, y: 20 };

describe("view matrix", () => {
  it("maps plan millimetres to screen pixels and back", () => {
    expect(planToScreen(view, { x: 1000, y: 500 })).toEqual({ x: 140, y: 70 });
    expect(screenToPlan(view, { x: 140, y: 70 })).toEqual({ x: 1000, y: 500 });
  });

  it("pans by a screen distance without changing the scale", () => {
    expect(panBy(view, 15, -5)).toEqual({ scale: 0.1, x: 55, y: 15 });
  });

  it("zooms about a screen point, which stays where it is", () => {
    const anchor = { x: 300, y: 200 };
    const before = screenToPlan(view, anchor);
    const zoomed = zoomAt(view, anchor, 2);
    expect(zoomed.scale).toBeCloseTo(0.2);
    const after = screenToPlan(zoomed, anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("never zooms past the scale limits", () => {
    expect(zoomAt(view, { x: 0, y: 0 }, 1e9).scale).toBe(MAX_SCALE);
    expect(zoomAt(view, { x: 0, y: 0 }, 1e-9).scale).toBe(MIN_SCALE);
  });

  it("keeps the anchor fixed when the zoom is clamped", () => {
    const anchor = { x: 300, y: 200 };
    const before = screenToPlan(view, anchor);
    const after = screenToPlan(zoomAt(view, anchor, 1e9), anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  describe("fit", () => {
    const size = { width: 800, height: 600 };

    it("centres the plan bounds in the viewport with the padding around them", () => {
      // 10 m x 5 m: width is the limit, (800 - 2 * 50) / 10000 mm
      const fitted = fitView({ minX: 2000, minY: 1000, maxX: 12000, maxY: 6000 }, size, 50);
      expect(fitted.scale).toBeCloseTo(0.07);
      const topLeft = planToScreen(fitted, { x: 2000, y: 1000 });
      const bottomRight = planToScreen(fitted, { x: 12000, y: 6000 });
      expect(topLeft.x).toBeCloseTo(50);
      expect(bottomRight.x).toBeCloseTo(750);
      expect((topLeft.y + bottomRight.y) / 2).toBeCloseTo(300);
    });

    it("fits by height when the plan is tall", () => {
      const fitted = fitView({ minX: 0, minY: 0, maxX: 1000, maxY: 10000 }, size, 50);
      expect(fitted.scale).toBeCloseTo(0.05);
    });

    it("puts the origin in the middle of an empty plan", () => {
      const fitted = fitView(null, size, 50);
      expect(planToScreen(fitted, { x: 0, y: 0 })).toEqual({ x: 400, y: 300 });
      expect(fitted.scale).toBeGreaterThanOrEqual(MIN_SCALE);
      expect(fitted.scale).toBeLessThanOrEqual(MAX_SCALE);
    });

    it("copes with a viewport that has no size yet", () => {
      const fitted = fitView({ minX: 0, minY: 0, maxX: 1000, maxY: 1000 }, { width: 0, height: 0 }, 50);
      expect(Number.isFinite(fitted.scale)).toBe(true);
      expect(fitted.scale).toBeGreaterThanOrEqual(MIN_SCALE);
    });

    it("does not zoom a single point to the limit", () => {
      const fitted = fitView({ minX: 5, minY: 5, maxX: 5, maxY: 5 }, size, 50);
      expect(fitted.scale).toBeLessThanOrEqual(MAX_SCALE);
      expect(Number.isFinite(fitted.x)).toBe(true);
    });
  });

  it("shows 100% at 100 pixels per metre", () => {
    expect(zoomPercent({ scale: 0.1, x: 0, y: 0 })).toBe(100);
    expect(zoomPercent({ scale: 0.05, x: 0, y: 0 })).toBe(50);
  });
});

describe("revealPoint", () => {
  const view: View = { scale: 0.1, x: 0, y: 0 };
  const viewport = { width: 800, height: 600 };

  it("leaves the view alone when the point is already on screen", () => {
    expect(revealPoint(view, viewport, { x: 3000, y: 2000 }, 40)).toBe(view);
  });

  it("centres the point, keeping the scale, when it is off screen", () => {
    const next = revealPoint(view, viewport, { x: 20000, y: 1000 }, 40);
    expect(next.scale).toBe(0.1);
    expect(planToScreen(next, { x: 20000, y: 1000 })).toEqual({ x: 400, y: 300 });
  });

  it("treats a point in the margin at the edge as off screen", () => {
    const next = revealPoint(view, viewport, { x: 7900, y: 3000 }, 40);
    expect(planToScreen(next, { x: 7900, y: 3000 })).toEqual({ x: 400, y: 300 });
  });
});
