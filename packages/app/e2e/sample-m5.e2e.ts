import { expect, test } from "@playwright/test";
import type { Plan } from "@wirepath/engine";
import { EAVES, GARAGE, ROOF } from "./exampleHouse.ts";
import { routed } from "./helpers.ts";
import { traceSample } from "./houseTraces.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";
import {
  addOutdoorSwitch,
  attic,
  expected,
  newEmptyProject,
  placeDevices,
  placed,
  planOf,
  saveFixture,
  summary,
  warningsOf,
  openTrace,
  saveTrace,
} from "./m4Trace.ts";
import { fixIpWarnings, shownWarnings } from "./m5Checks.ts";
import {
  AREAS,
  DEVICES,
  FINAL_WARNINGS,
  HAND_EDITS,
  IP_WARNINGS,
  RULE_WARNINGS,
  WARNINGS,
} from "./sampleM5House.ts";

/*
 * Milestone 5 (#258, PRD #256 "Testing Decisions" → End to end): the sample house traced again
 * from docs/example-floorplan.png through the UI (houseTraces.ts), with the devices, attic areas
 * and hand edits of sampleM5House.ts, then Milestone 4's acceptance run (m4Acceptance.ts). The
 * finished plan, routes included, is the engine fixture fixtures/m5/sample-plan.json. The
 * Milestone 4 spec (sample-m4.e2e.ts) stays as it is.
 * Since #286 an ordinary run opens the saved trace (fixtures/traces/sample-m5.plan.json) and runs the
 * acceptance checks on it; the `@trace` test below is the mouse trace that rewrites it, run on demand
 * (`pnpm e2e:trace`). It carries the routes the trace had, so the acceptance run starts where the trace did.
 * Milestone 5's own checks follow (#277, m5Checks.ts): the IP Warnings fixed first, then the list
 * the untouched proposal leaves (the sample house has no trigger edit).
 */

test.use({ viewport: { width: 1600, height: 1000 } });

/** What the traced house must be: the devices, the Warnings, the topology the trace leaves. */
const checks = (plan: Plan) => {
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Living"]]);
  expect(warningsOf(plan)).toEqual(RULE_WARNINGS);
  // No device in the detached Garage.
  const garageId = plan.spaces.find((s) => s.name === GARAGE.room.name)!.id;
  expect(plan.devices.filter((x) => x.spaceId === garageId)).toEqual([]);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);
};

test(
  "sample house, Milestone 5: open the saved trace, route it, accept it",
  { tag: "@timing" },
  async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await watchLongTasks(page);
    checks(await openTrace(page, "sample", "m5"));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    await acceptance(page, testInfo, HAND_EDITS, WARNINGS);

    // Milestone 5 (#277): the IP Warnings first, each fixed with Set IP44 (Unverified: the IP rule
    // is not confirmed here). The sample house has no trigger edit: what is left is the untouched
    // proposal's own Warnings.
    await fixIpWarnings(page, { count: IP_WARNINGS, unverified: true });
    expect(await shownWarnings(page)).toEqual(FINAL_WARNINGS);
  },
);

// The mouse trace: run by hand when the house's trace must be redone (E2E_TRACE=1, or the
// "e2e trace" workflow), it rewrites the saved trace and the engine fixture.
test(
  "sample house, Milestone 5: trace it, place the devices and areas, route it, save the fixture",
  { tag: "@trace" },
  async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    await watchLongTasks(page);
    await newEmptyProject(page);
    const d = await traceSample(page);
    await placeDevices(page, d, DEVICES);
    await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();
    await attic(page, d, ROOF, EAVES, AREAS);

    // The outdoor light's switch, with Add switch: inside, beside the entrance door nearest it.
    expect(await addOutdoorSwitch(page)).toMatch(/^Switch added in Living, /);

    const plan = await planOf(page);
    await page.screenshot({ path: testInfo.outputPath("sample-m5.png") });
    testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
    checks(plan);
    await routed(page); // the routes are part of the saved trace
    saveTrace("sample", "m5", await planOf(page));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
    saveFixture("sample", finished, "m5");
  },
);
