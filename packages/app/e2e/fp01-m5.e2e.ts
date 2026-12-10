import { expect, test } from "@playwright/test";
import type { Plan } from "@wirepath/engine";
import { EAVES, ROOF } from "./fp01House.ts";
import {
  AREAS,
  DEVICES,
  FINAL_WARNINGS,
  HAND_EDITS,
  IP_WARNINGS,
  RULE_WARNINGS,
  triggeredWarnings,
  WARNINGS,
} from "./fp01M5House.ts";
import {
  circuitOf,
  clickFirstFix,
  closeProjectSettings,
  deviceIn,
  expectLocked,
  fixIpWarnings,
  openWarnings,
  pickChip,
  shownWarnings,
} from "./m5Checks.ts";
import { routed } from "./helpers.ts";
import { traceFp01 } from "./houseTraces.ts";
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

/*
 * Milestone 5 (#258, PRD #256 "Testing Decisions" → End to end): docs/fp-01.png traced again
 * through the UI (houseTraces.ts), with the devices, attic areas and hand edits of fp01M5House.ts,
 * then Milestone 4's acceptance run (m4Acceptance.ts). The finished plan, routes included, is the
 * engine fixture fixtures/m5/fp01-plan.json. The Milestone 4 spec (fp01-m4.e2e.ts) stays as it is.
 * Since #286 an ordinary run opens the saved trace (fixtures/traces/fp01-m5.plan.json) and runs the
 * acceptance checks on it; the `@trace` test below is the mouse trace that rewrites it, run on demand
 * (`pnpm e2e:trace`). It carries the routes the trace had, so the acceptance run starts where the trace did.
 * Milestone 5's own checks follow (#277, m5Checks.ts): the IP rule confirmed, the IP Warnings fixed,
 * two trigger edits (breaker too big, No 30 mA), their first fixes, the final list.
 */

test.use({ viewport: { width: 1600, height: 1000 } });

/** What the traced house must be: the devices, the Warnings, the topology the trace leaves. */
const checks = (plan: Plan) => {
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Family room"]]);
  expect(warningsOf(plan)).toEqual(RULE_WARNINGS);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);
};

test(
  "fp-01, Milestone 5: open the saved trace, route it, accept it",
  { tag: "@timing" },
  async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await watchLongTasks(page);
    checks(await openTrace(page, "fp01", "m5"));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    await acceptance(page, testInfo, HAND_EDITS, WARNINGS);

    // Milestone 5 (#277). The IP rule confirmed in Rules, from the list's Confirm rules banner: its
    // Warnings lose the Unverified tag (the other houses keep it). Then the IP Warnings, each fixed
    // with Set IP44.
    const drawer = await openWarnings(page);
    await drawer.getByRole("button", { name: "Confirm rules" }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });
    await expect(settings.getByRole("tab", { name: "Rules" })).toHaveAttribute("aria-selected", "true");
    await settings.getByRole("button", { name: "Confirm IP rating by room type" }).click();
    await closeProjectSettings(page);
    expect((await planOf(page)).ruleSet.confirmed).toEqual(["ip-rating-by-room-type"]);
    await fixIpWarnings(page, { count: IP_WARNINGS, unverified: false });

    // The trigger edits, on the Circuit cards' chips: the Kitchen lights Circuit set to B16 (its
    // cable stays 1.5 mm²), the Bathroom socket's Circuit set to No RCD.
    const plan = await planOf(page);
    const kitchen = circuitOf(plan, deviceIn(plan, "Kitchen", "light-ceiling").id);
    const bathroom = circuitOf(plan, deviceIn(plan, "Bathroom", "socket").id);
    await pickChip(page, new RegExp(`^${kitchen.label} breaker: B10$`), "B16");
    await pickChip(page, new RegExp(`^${bathroom.label} 30 mA: `), "No RCD");
    expect(await shownWarnings(page)).toEqual(triggeredWarnings(kitchen.label, bathroom.label));

    // Each Warning's first fix, and the field it sets shows Locked.
    await clickFirstFix(page, `${kitchen.label} has B16`, "Use B10");
    await expectLocked(page, kitchen.id, "Breaker");
    expect((await planOf(page)).circuits.find((c) => c.id === kitchen.id)!.breaker.ratingA).toBe(10);
    await clickFirstFix(page, `No 30 mA RCD: ${bathroom.label}`, /^Add to RCD \d+$/);
    await expectLocked(page, bathroom.id, "30 mA");
    expect((await planOf(page)).circuits.find((c) => c.id === bathroom.id)!.rcd).toBe("group");
    expect(await shownWarnings(page)).toEqual(FINAL_WARNINGS);
  },
);

// The mouse trace: run by hand when the house's trace must be redone (E2E_TRACE=1, or the
// "e2e trace" workflow), it rewrites the saved trace and the engine fixture.
test(
  "fp-01, Milestone 5: trace it, place the devices and areas, route it, save the fixture",
  { tag: "@trace" },
  async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    await watchLongTasks(page);
    await newEmptyProject(page);
    const d = await traceFp01(page);
    await placeDevices(page, d, DEVICES);
    await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();
    await attic(page, d, ROOF, EAVES, AREAS);

    // The outdoor light's switch, with Add switch: inside, beside the entrance door nearest it.
    expect(await addOutdoorSwitch(page)).toMatch(/^Switch added in Family room, /);

    const plan = await planOf(page);
    await page.screenshot({ path: testInfo.outputPath("fp01-m5.png") });
    testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
    checks(plan);
    await routed(page); // the routes are part of the saved trace
    saveTrace("fp01", "m5", await planOf(page));

    // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
    const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
    saveFixture("fp01", finished, "m5");
  },
);
