import { expect, test } from "@playwright/test";
import { EAVES, LEVELS, ROOF } from "./fp03House.ts";
import { AREAS, FIRST_DEVICES, GROUND_DEVICES, HAND_EDITS, STAIRS_LINKS, WARNINGS } from "./fp03M5House.ts";
import { traceFp03 } from "./houseTraces.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";
import {
  addOutdoorSwitch,
  attic,
  expected,
  linkSwitches,
  newEmptyProject,
  placed,
  planOf,
  saveFixture,
  summary,
  warningsOf,
} from "./m4Trace.ts";

/*
 * Milestone 5 (#258, PRD #256 "Testing Decisions" → End to end): docs/fp-03.png, the two-storey
 * house, traced again through the UI (houseTraces.ts), with the devices of both floors, the attic
 * areas on the First floor and the hand edits of fp03M5House.ts, then Milestone 4's acceptance run
 * (m4Acceptance.ts). The topology is the tool's proposal, plus the one link the device rule asks
 * for that a proposal cannot make: the stairs' switches, one per Level, switch both stair lights.
 * The finished plan, routes included, is the engine fixture fixtures/m5/fp03-plan.json. The
 * Milestone 4 spec (fp03-m4.e2e.ts) stays as it is.
 */

const levelNamed = (plan: Awaited<ReturnType<typeof planOf>>, name: string) =>
  plan.levels.find((l) => l.name === name)!;

// A wide window for the wide plan, as the Milestone 3 spec has it.
test.use({ viewport: { width: 2400, height: 1400 } });

test("fp-03, Milestone 5: trace both floors, place the devices and areas, link the stairs, route it, save the fixture", async ({
  page,
}, testInfo) => {
  test.setTimeout(360_000);
  await watchLongTasks(page);
  await newEmptyProject(page);

  const first = await traceFp03(page, { ground: GROUND_DEVICES, first: FIRST_DEVICES });
  await attic(page, first, ROOF, EAVES, AREAS);

  // Two-way across the Levels: each stairs switch turns on the other floor's stair light too.
  await linkSwitches(page, /^Edit L\d+\b.*Living\/Bath/, STAIRS_LINKS);

  // The outdoor light's switch, with Add switch: inside, beside the entrance door nearest it.
  expect(await addOutdoorSwitch(page)).toMatch(/^Switch added in Entry, /);

  const plan = await planOf(page);
  await page.screenshot({ path: testInfo.outputPath("fp03-m5.png") });
  testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
  const groundLevel = levelNamed(plan, LEVELS.ground.name);
  const firstLevel = levelNamed(plan, LEVELS.first.name);
  expect(placed(plan, groundLevel.id)).toEqual([...expected(GROUND_DEVICES), ["switch", "wall", "Entry"]]);
  expect(placed(plan, firstLevel.id)).toEqual(expected(FIRST_DEVICES));
  expect(warningsOf(plan)).toEqual([]);

  // The stair lights: each switched from both Levels.
  const inRoom = (name: string, type: string) => {
    const space = plan.spaces.find((s) => s.name === name)!.id;
    return plan.devices.find((x) => x.spaceId === space && x.type === type)!.id;
  };
  const stairSwitches = [inRoom("Staircase", "switch"), inRoom("Stairwell", "switch")].sort();
  for (const light of [inRoom("Staircase", "light-ceiling"), inRoom("Stairwell", "light-ceiling")]) {
    const switches = plan.switchedOutputs
      .filter((o) => o.lightIds.includes(light))
      .flatMap((o) => o.switches.map((s) => s.deviceId));
    expect([...new Set(switches)].sort()).toEqual(stairSwitches);
  }
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(AREAS.map((a) => a.kind));
  expect(plan.atticAreas.every((a) => a.levelId === firstLevel.id)).toBe(true);
  expect(plan.cables.length).toBeGreaterThan(0);

  // The proposed topology, the four hand edits, every cable routed, the exact Warnings.
  const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  saveFixture("fp03", finished, "m5");
});
