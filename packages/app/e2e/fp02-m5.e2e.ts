import { expect, test } from "@playwright/test";
import { EAVES, ROOF } from "./fp02House.ts";
import { AREAS, DEVICES, HAND_EDITS, WARNINGS } from "./fp02M5House.ts";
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
 * Milestone 5 (#258, PRD #256 "Testing Decisions" → End to end): docs/fp-02.jpg traced again
 * through the UI (houseTraces.ts), with the devices, attic areas and hand edits of fp02M5House.ts,
 * then Milestone 4's acceptance run (m4Acceptance.ts). The finished plan, routes included, is the
 * engine fixture fixtures/m5/fp02-plan.json. The Milestone 4 spec (fp02-m4.e2e.ts) stays as it is.
 */

// A tall window for the tall plan, as the Milestone 3 spec has it.
test.use({ viewport: { width: 1500, height: 2400 } });

test("fp-02, Milestone 5: trace it, place the devices and areas, route it, save the fixture", async ({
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
  await page.screenshot({ path: testInfo.outputPath("fp02-m5.png") });
  testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
  expect(placed(plan)).toEqual([...expected(DEVICES), ["switch", "wall", "Garage"]]);
  expect(warningsOf(plan)).toEqual([]);
  // The Entry's two switches are one two-way output for its light.
  const entry = plan.spaces.find((s) => s.name === "Entry")!.id;
  const entryLight = plan.devices.find((x) => x.spaceId === entry && x.type === "light-ceiling")!.id;
  expect(plan.switchedOutputs.find((o) => o.lightIds.includes(entryLight))!.switches).toHaveLength(2);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.cables.length).toBeGreaterThan(0);

  // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
  const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  saveFixture("fp02", finished, "m5");
});
