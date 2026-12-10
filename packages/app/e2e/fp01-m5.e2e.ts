import { expect, test } from "@playwright/test";
import { EAVES, ROOF } from "./fp01House.ts";
import { AREAS, DEVICES, HAND_EDITS, WARNINGS } from "./fp01M5House.ts";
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
} from "./m4Trace.ts";

/*
 * Milestone 5 (#258, PRD #256 "Testing Decisions" → End to end): docs/fp-01.png traced again
 * through the UI (houseTraces.ts), with the devices, attic areas and hand edits of fp01M5House.ts,
 * then Milestone 4's acceptance run (m4Acceptance.ts). The finished plan, routes included, is the
 * engine fixture fixtures/m5/fp01-plan.json. The Milestone 4 spec (fp01-m4.e2e.ts) stays as it is.
 */

test.use({ viewport: { width: 1600, height: 1000 } });

test("fp-01, Milestone 5: trace it, place the devices and areas, route it, save the fixture", async ({
  page,
}, testInfo) => {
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
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Family room"]]);
  expect(warningsOf(plan)).toEqual([]);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);

  // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
  const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  saveFixture("fp01", finished, "m5");
});
