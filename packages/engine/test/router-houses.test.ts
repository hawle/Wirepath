import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildRoutingInput, route, type Plan, type RoutingResult } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The router on the four houses (PRD #172 "Testing Decisions" → Router, the four houses; #193):
 * the plans the Milestone 4 trace specs save (packages/app/e2e/*-m4.e2e.ts: devices, areas and the
 * proposed topology, no routes). Each routes every cable, the same for shuffled input, its total
 * cable length within ±5 % of the saved total, and the cable the routes share along the Trunk area
 * within ±5 % of the saved Trunk length. A full route takes under 3 s (fp-03 is the largest).
 */

/**
 * The saved totals: what the router gave when the fixtures were made (mm). When a router change
 * moves a house past ±5 % on purpose, or the e2e specs save new fixtures, set them to the new
 * `result.summary.totalLengthMm` / `trunkLengthMm`.
 */
const HOUSES = {
  sample: { totalMm: 302_522, trunkMm: 40_806 },
  fp01: { totalMm: 285_947, trunkMm: 23_717 },
  fp02: { totalMm: 526_696, trunkMm: 123_738 },
  fp03: { totalMm: 608_702, trunkMm: 53_912 },
} as const;

const fixture = (house: string) => new URL(`./fixtures/m4/${house}-plan.json`, import.meta.url);
const load = (house: string): Plan =>
  deepFreeze(parseAnyPlan(JSON.parse(readFileSync(fixture(house), "utf8"))).plan);

const within5 = (actual: number, saved: number) => {
  expect(actual).toBeGreaterThanOrEqual(saved * 0.95);
  expect(actual).toBeLessThanOrEqual(saved * 1.05);
};

describe("route: the four houses", () => {
  for (const [house, saved] of Object.entries(HOUSES)) {
    it(`${house}: routes every cable, the same for shuffled input, near its saved lengths`, () => {
      const plan = load(house);
      const input = buildRoutingInput(plan);
      const started = performance.now();
      const result = route(input);
      const ms = performance.now() - started;
      expect(ms).toBeLessThan(3000);
      // Every cable has a route: no No route found, and no box in the attic either.
      expect(result.warnings).toEqual([]);
      expect(result.summary.noRouteCount).toBe(0);
      expect(result.routes.map((r) => r.cableId).sort()).toEqual(plan.cables.map((c) => c.id).sort());
      within5(result.summary.totalLengthMm, saved.totalMm);
      within5(result.summary.trunkLengthMm, saved.trunkMm);

      const shuffled = {
        ...input,
        cables: [...input.cables].reverse(),
        terminals: [...input.terminals].reverse(),
        stretches: [...input.stretches].reverse(),
        levels: [...input.levels].reverse(),
      };
      expect(route(shuffled)).toEqual(result);
      const reversed: Plan = {
        ...plan,
        devices: [...plan.devices].reverse(),
        cables: [...plan.cables].reverse(),
        boxes: [...plan.boxes].reverse(),
        wallFaces: [...plan.wallFaces].reverse(),
        walls: [...plan.walls].reverse(),
        spaces: [...plan.spaces].reverse(),
        openings: [...plan.openings].reverse(),
        atticAreas: [...plan.atticAreas].reverse(),
        levels: [...plan.levels].reverse(),
      };
      expect(route(buildRoutingInput(reversed))).toEqual(result);
    }, 20_000);
  }
});

/*
 * Project settings → Routing on fp-01 (#314): a Trunk area along the middle of the house (x 600..
 * 11600, y 5200..5500), an Avoid area over a room (x 6704..8138, y 1232..4517) with a ceiling light
 * under it (device-14), and a Keep-out area. Its Waypoints are left out, so no cable is held in open
 * attic.
 */
type Rect = { x0: number; y0: number; x1: number; y1: number };
type Pt = { x: number; y: number };
/**
 * An attic path on fp-01's axis-aligned 100 mm lattice as lattice steps in order: its length, and
 * whether an end of it lies in one of the rectangles, border included.
 */
function areaSteps(path: readonly Pt[], rects: Rect[]): { mm: number; inArea: boolean }[] {
  const within = (x: number, y: number) =>
    rects.some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
  const steps: { mm: number; inArea: boolean }[] = [];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const n = Math.max(1, Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 100));
    for (let k = 0; k < n; k++) {
      const at = (t: number) => [a.x + ((b.x - a.x) * t) / n, a.y + ((b.y - a.y) * t) / n] as const;
      const [p, q] = [at(k), at(k + 1)];
      steps.push({ mm: Math.hypot(q[0] - p[0], q[1] - p[1]), inArea: within(...p) || within(...q) });
    }
  }
  return steps;
}
/** The 8-way lattice distance from a point to the nearest rectangle, plus a step for the lattice. */
const reach = (p: Pt, rects: Rect[]) =>
  Math.min(
    ...rects.map((r) => {
      const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
      const dy = Math.max(r.y0 - p.y, 0, p.y - r.y1);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy) + 150;
    }),
  );

describe("route: the attic area settings on fp-01", () => {
  const TRUNK = { x0: 600, y0: 5200, x1: 11600, y1: 5500 };
  const AVOID = { x0: 6704, y0: 1232, x1: 8138, y1: 4517 };
  const plan: Plan = { ...load("fp01"), waypoints: [] };
  const withAttic = (attic: Partial<Plan["preferences"]["routingWeights"]["attic"]>): Plan => {
    const weights = plan.preferences.routingWeights;
    const routingWeights = { ...weights, attic: { ...weights.attic, ...attic } };
    return { ...plan, preferences: { ...plan.preferences, routingWeights } };
  };
  const outsideTrunk = (r: RoutingResult) => r.summary.atticLengthMm - r.summary.trunkLengthMm;
  const neutral = route(buildRoutingInput(plan));

  it("Avoid: every cable routed, with less attic cable outside the Trunk area", () => {
    const avoid = route(buildRoutingInput(withAttic({ outsideAreas: "avoid" })));
    expect(avoid.warnings).toEqual([]);
    expect(outsideTrunk(avoid)).toBeLessThan(outsideTrunk(neutral) * 0.75);
  });

  it("Keep-out: every cable routed, in open attic only on the short way from an area to a Drop", () => {
    const result = route(buildRoutingInput(withAttic({ outsideAreas: "keep-out" })));
    expect(result.warnings).toEqual([]);
    expect(outsideTrunk(result)).toBeLessThan(outsideTrunk(neutral));
    // Each attic Route leg runs from a Drop to a Drop: open attic no longer than the way from that
    // Drop to the nearest area, then only the areas, then open attic again to the other Drop.
    const areas = [TRUNK, AVOID];
    for (const leg of result.routeLegs.filter((l) => l.kind === "attic")) {
      const steps = areaSteps(leg.path, areas);
      const [start, end] = [reach(leg.path[0]!, areas), reach(leg.path.at(-1)!, areas)];
      const first = steps.findIndex((s) => s.inArea);
      const last = steps.map((s) => s.inArea).lastIndexOf(true);
      const mm = (list: typeof steps) => list.reduce((sum, s) => sum + s.mm, 0);
      if (first < 0) {
        expect(mm(steps)).toBeLessThanOrEqual(start + end);
        continue;
      }
      expect(mm(steps.slice(0, first))).toBeLessThanOrEqual(start);
      expect(steps.slice(first, last + 1).every((s) => s.inArea)).toBe(true);
      expect(mm(steps.slice(last + 1))).toBeLessThanOrEqual(end);
    }
  });

  it("Crossings off: no route enters the Avoid area, and the light under it gets No route found", () => {
    const result = route(buildRoutingInput(withAttic({ allowCrossings: false })));
    expect(neutral.crossings).not.toEqual([]);
    expect(result.crossings).toEqual([]);
    const lit = plan.cables.filter((c) => c.to === "device-14" || c.from === "device-14").map((c) => c.id);
    expect(lit.length).toBeGreaterThan(0);
    expect(result.warnings).toEqual(
      lit.sort().map((id) => expect.objectContaining({ ruleId: "no-route-found", objectIds: [id] })),
    );
  });
});
