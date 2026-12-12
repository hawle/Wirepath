import type { Edit, Plan, RoutingWeights } from "../src/index.ts";

/** The `setPreferences` edit that changes some of a plan's attic routing settings (Project settings → Routing). */
export const atticSettings = (plan: Plan, attic: Partial<RoutingWeights["attic"]>): Edit => {
  const weights = plan.preferences.routingWeights;
  return {
    type: "setPreferences",
    preferences: { routingWeights: { ...weights, attic: { ...weights.attic, ...attic } } },
  };
};

/** An axis-aligned rectangle in plan mm. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Step {
  /** Its length, whole mm (100 straight, 141 diagonal). */
  mm: number;
  /** An end of it lies in one of the rectangles, border included. */
  inArea: boolean;
}

/**
 * An attic path on an axis-aligned 100 mm lattice as lattice steps in order, split at the first and
 * the last step in the rectangles: the length outside them before (all of it when no step is in
 * one), the steps from the first to the last, and the length outside them after.
 */
export function areaStretches(
  path: readonly { x: number; y: number }[],
  rects: readonly Rect[],
): { before: number; between: Step[]; after: number } {
  const within = (x: number, y: number) =>
    rects.some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
  const steps: Step[] = [];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const n = Math.max(1, Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 100));
    for (let k = 0; k < n; k++) {
      const at = (t: number) => [a.x + ((b.x - a.x) * t) / n, a.y + ((b.y - a.y) * t) / n] as const;
      const [p, q] = [at(k), at(k + 1)];
      steps.push({
        mm: Math.round(Math.hypot(q[0] - p[0], q[1] - p[1])),
        inArea: within(...p) || within(...q),
      });
    }
  }
  const mm = (list: Step[]) => list.reduce((sum, s) => sum + s.mm, 0);
  const first = steps.findIndex((s) => s.inArea);
  if (first < 0) return { before: mm(steps), between: [], after: 0 };
  const last = steps.map((s) => s.inArea).lastIndexOf(true);
  return {
    before: mm(steps.slice(0, first)),
    between: steps.slice(first, last + 1),
    after: mm(steps.slice(last + 1)),
  };
}
