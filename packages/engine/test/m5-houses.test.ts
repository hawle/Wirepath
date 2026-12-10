import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildRoutingInput, route } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The four Milestone 5 acceptance houses (PRD #256 "Testing Decisions" → End to end, #258): the
 * plans the `*-m5.e2e.ts` specs save (packages/app/e2e), traced again from their images with the
 * Milestone 4 device rule and hand edits. Unlike the Milestone 4 fixtures they keep their routes:
 * the finished plan, as the user would save it, for the wiring, BOM and circuit tests to build on.
 * Here each one loads as a current-version plan, holds a saved route for every cable, and routes
 * every cable again with no No route found.
 */

const HOUSES = ["sample", "fp01", "fp02", "fp03"] as const;

const fixture = (house: string) => new URL(`./fixtures/m5/${house}-plan.json`, import.meta.url);
const load = (house: string) => {
  const { plan, upgraded } = parseAnyPlan(JSON.parse(readFileSync(fixture(house), "utf8")));
  return { plan: deepFreeze(plan), upgraded };
};

describe("the Milestone 5 houses", () => {
  for (const house of HOUSES) {
    it(`${house}: loads, and every cable has a route`, () => {
      const { plan, upgraded } = load(house);
      // Saved in the current format: no upgrade on open.
      expect(upgraded).toBe(false);
      expect(plan.cables.length).toBeGreaterThan(0);

      // The saved routes: one per cable, over saved Route legs.
      const cableIds = plan.cables.map((c) => c.id).sort();
      expect(plan.routes.map((r) => r.cableId).sort()).toEqual(cableIds);
      const legs = new Set(plan.segments.map((s) => s.id));
      expect(plan.routes.flatMap((r) => r.segmentIds).filter((id) => !legs.has(id))).toEqual([]);

      // Routed again: every cable, no No route found.
      const result = route(buildRoutingInput(plan));
      expect(result.summary.noRouteCount).toBe(0);
      expect(result.warnings.map((w) => w.ruleId)).not.toContain("no-route-found");
      expect(result.routes.map((r) => r.cableId).sort()).toEqual(cableIds);
    }, 20_000);
  }
});
