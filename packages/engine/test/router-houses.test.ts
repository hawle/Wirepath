import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyEdit, buildRoutingInput, route, type Plan, type RoutingResult } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { areaStretches, atticSettings, type Rect } from "./attic-settings.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The router on the four houses (PRD #172 "Testing Decisions" → Router, the four houses; #193):
 * the plans the Milestone 4 trace specs saved (fixtures/m4: devices, areas and the proposed
 * topology, no routes; frozen since those specs gave way to the Milestone 5 ones). Each routes every
 * cable, the same for shuffled input, its total cable length within ±5 % of the saved total, and the
 * cable the routes share along the Trunk area within ±5 % of the saved Trunk length. A full route
 * takes under 3 s (fp-03 is the largest).
 */

/**
 * The saved totals: what the router gave when the fixtures were made (mm). When a router change
 * moves a house past ±5 % on purpose, set them to the new `result.summary.totalLengthMm` /
 * `trunkLengthMm`.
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
 * under it (device-14), and a Keep-out area. Its Waypoints are left out, so no cable is held outside
 * the areas.
 */
describe("route: the attic area settings on fp-01", () => {
  const TRUNK: Rect = { x0: 600, y0: 5200, x1: 11600, y1: 5500 };
  const AVOID: Rect = { x0: 6704, y0: 1232, x1: 8138, y1: 4517 };
  const plan: Plan = { ...load("fp01"), waypoints: [] };
  const routedWith = (attic: Parameters<typeof atticSettings>[1]) =>
    route(buildRoutingInput(applyEdit(plan, atticSettings(plan, attic))));
  const outsideTrunk = (r: RoutingResult) => r.summary.atticLengthMm - r.summary.trunkLengthMm;
  const neutral = route(buildRoutingInput(plan));
  /** The 8-way lattice distance from a point to the nearest rectangle, plus a step for the lattice. */
  const reach = (p: { x: number; y: number }, rects: Rect[]) =>
    Math.min(
      ...rects.map((r) => {
        const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
        const dy = Math.max(r.y0 - p.y, 0, p.y - r.y1);
        return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy) + 150;
      }),
    );

  it("Avoid: every cable routed, with less attic cable outside the Trunk area", () => {
    const avoid = routedWith({ outsideAreas: "avoid" });
    expect(avoid.warnings).toEqual([]);
    expect(outsideTrunk(avoid)).toBeLessThan(outsideTrunk(neutral) * 0.75);
  });

  it("Keep-out: every cable routed, outside the areas only on the short way from one to a Drop", () => {
    const result = routedWith({ outsideAreas: "keep-out" });
    expect(result.warnings).toEqual([]);
    expect(outsideTrunk(result)).toBeLessThan(outsideTrunk(neutral));
    // Each attic Route leg runs from a Drop to a Drop: outside the areas no longer than the way from
    // that Drop to the nearest one, then only the areas, then outside them again to the other Drop.
    const areas = [TRUNK, AVOID];
    for (const leg of result.routeLegs.filter((l) => l.kind === "attic")) {
      const { before, between, after } = areaStretches(leg.path, areas);
      const [start, end] = [reach(leg.path[0]!, areas), reach(leg.path.at(-1)!, areas)];
      if (between.length === 0) {
        expect(before).toBeLessThanOrEqual(start + end);
        continue;
      }
      expect(before).toBeLessThanOrEqual(start);
      expect(between.every((s) => s.inArea)).toBe(true);
      expect(after).toBeLessThanOrEqual(end);
    }
  });

  it("Crossings off: no route enters the Avoid area, and the light under it gets No route found", () => {
    const result = routedWith({ allowCrossings: false });
    expect(neutral.crossings).not.toEqual([]);
    expect(result.crossings).toEqual([]);
    const lit = plan.cables.filter((c) => c.to === "device-14" || c.from === "device-14").map((c) => c.id);
    expect(lit.length).toBeGreaterThan(0);
    expect(result.warnings).toEqual(
      lit.sort().map((id) => expect.objectContaining({ ruleId: "no-route-found", objectIds: [id] })),
    );
  });
});
