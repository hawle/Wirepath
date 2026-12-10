import { expect, test } from "@playwright/test";
import { EAVES, GARAGE, ROOF } from "./exampleHouse.ts";
import { traceSample } from "./houseTraces.ts";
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
import { AREAS, DEVICES, HAND_EDITS, WARNINGS } from "./sampleM4House.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";

/*
 * Milestone 4 (#193): the sample house traced again from docs/example-floorplan.png through the
 * UI (houseTraces.ts), with the Milestone 4 devices and attic areas (sampleM4House.ts); the
 * topology is the tool's proposal. The finished plan is the engine fixture
 * fixtures/m4/sample-plan.json, which the router house tests route. The Milestone 2 acceptance
 * test (acceptance.e2e.ts) stays as it is.
 */

test.use({ viewport: { width: 1600, height: 1000 } });

test("sample house, Milestone 4: trace it, place the devices and areas, save the router fixture", async ({
  page,
}, testInfo) => {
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
  await page.screenshot({ path: testInfo.outputPath("sample-m4.png") });
  testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Living"]]);
  expect(warningsOf(plan)).toEqual([]);
  // No device in the detached Garage.
  const garageId = plan.spaces.find((s) => s.name === GARAGE.room.name)!.id;
  expect(plan.devices.filter((x) => x.spaceId === garageId)).toEqual([]);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);

  // The acceptance test (#194): the proposed topology, four hand edits, the pass criteria.
  const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  saveFixture("sample", finished);
});
