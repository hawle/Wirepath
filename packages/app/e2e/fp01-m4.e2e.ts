import { expect, test } from "@playwright/test";
import { EAVES, ROOF } from "./fp01House.ts";
import { AREAS, DEVICES, HAND_EDITS, WARNINGS } from "./fp01M4House.ts";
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
 * Milestone 4 (#193): docs/fp-01.png traced again through the UI (houseTraces.ts), with the
 * Milestone 4 devices and attic areas (fp01M4House.ts); the topology is the tool's proposal. The
 * finished plan is the engine fixture fixtures/m4/fp01-plan.json, which the router house tests
 * route. The Milestone 3 spec (fp01.e2e.ts) stays as it is.
 */

test.use({ viewport: { width: 1600, height: 1000 } });

test("fp-01, Milestone 4: trace it, place the devices and areas, save the router fixture", async ({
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
  await page.screenshot({ path: testInfo.outputPath("fp01-m4.png") });
  testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Family room"]]);
  expect(warningsOf(plan)).toEqual([]);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);

  // The acceptance test (#194): the proposed topology, four hand edits, the pass criteria.
  const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  saveFixture("fp01", finished);
});
