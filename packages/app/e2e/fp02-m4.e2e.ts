import { expect, test } from "@playwright/test";
import { EAVES, ROOF } from "./fp02House.ts";
import { AREAS, DEVICES, HAND_EDITS, WARNINGS } from "./fp02M4House.ts";
import { traceFp02 } from "./houseTraces.ts";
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
 * Milestone 4 (#193): docs/fp-02.jpg traced again through the UI (houseTraces.ts), with the
 * Milestone 4 devices and attic areas (fp02M4House.ts); the topology is the tool's proposal. The
 * finished plan is the engine fixture fixtures/m4/fp02-plan.json, which the router house tests
 * route. The Milestone 3 spec (fp02.e2e.ts) stays as it is.
 */

// A tall window for the tall plan, as the Milestone 3 spec has it.
test.use({ viewport: { width: 1500, height: 2400 } });

test("fp-02, Milestone 4: trace it, place the devices and areas, save the router fixture", async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  await watchLongTasks(page);
  await newEmptyProject(page);
  const d = await traceFp02(page);
  await placeDevices(page, d, DEVICES);
  await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();
  await attic(page, d, ROOF, EAVES, AREAS);

  // The outdoor light's switch, with Add switch: inside, beside the entrance door nearest it
  // (the porch light is nearer the Garage door than the front door).
  expect(await addOutdoorSwitch(page)).toMatch(/^Switch added in Garage, /);

  const plan = await planOf(page);
  await page.screenshot({ path: testInfo.outputPath("fp02-m4.png") });
  testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Garage"]]);
  expect(warningsOf(plan)).toEqual([]);
  // The Entry's two switches are one two-way output for its light.
  const entry = plan.spaces.find((s) => s.name === "Entry")!.id;
  const entryLight = plan.devices.find((x) => x.spaceId === entry && x.type === "light-ceiling")!.id;
  expect(plan.switchedOutputs.find((o) => o.lightIds.includes(entryLight))!.switches).toHaveLength(2);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);

  // The acceptance test (#194): the proposed topology, four hand edits, the pass criteria.
  const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  saveFixture("fp02", finished);
});
