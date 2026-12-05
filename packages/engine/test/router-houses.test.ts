import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildRoutingInput, route, type Plan } from "../src/index.ts";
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
  sample: { totalMm: 280_848, trunkMm: 31_468 },
  fp01: { totalMm: 289_086, trunkMm: 22_681 },
  fp02: { totalMm: 515_839, trunkMm: 118_402 },
  fp03: { totalMm: 600_826, trunkMm: 60_559 },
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
