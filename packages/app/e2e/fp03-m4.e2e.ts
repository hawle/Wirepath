import { expect, test } from "@playwright/test";
import type { Plan } from "@wirepath/engine";
import { EAVES, LEVELS, ROOF } from "./fp03House.ts";
import {
  AREAS,
  FIRST_DEVICES,
  GROUND_DEVICES,
  STAIRS_LINKS,
  HAND_EDITS,
  RULE_WARNINGS,
  WARNINGS,
} from "./fp03M4House.ts";
import { routed } from "./helpers.ts";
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
  openTrace,
  saveTrace,
} from "./m4Trace.ts";

/*
 * Milestone 4 (#193): docs/fp-03.png, the two-storey house, traced again through the UI the way
 * the Milestone 3 spec (fp03.e2e.ts, unchanged) does (houseTraces.ts), with the Milestone 4
 * devices of both floors and the attic areas on the First floor (fp03M4House.ts). The topology is
 * the tool's proposal, plus the one link the device rule asks for that a proposal cannot make: the
 * stairs' switches, one per Level, switch both stair lights. The finished plan is the engine
 * fixture fixtures/m4/fp03-plan.json, which the router house tests route.
 * Since #286 an ordinary run opens the saved trace (fixtures/traces/fp03-m4.plan.json) and runs the
 * acceptance checks on it; the `@trace` test below is the mouse trace that rewrites it, run on demand
 * (`pnpm e2e:trace`). It carries the routes the trace had, so the acceptance run starts where the trace did.
 */

const levelNamed = (plan: Awaited<ReturnType<typeof planOf>>, name: string) =>
  plan.levels.find((l) => l.name === name)!;

// A wide window for the wide plan, as the Milestone 3 spec has it.
test.use({ viewport: { width: 2400, height: 1400 } });

/** What the traced house must be: the devices, the Warnings, the topology the trace leaves. */
const checks = (plan: Plan) => {
  const groundLevel = levelNamed(plan, LEVELS.ground.name);
  const firstLevel = levelNamed(plan, LEVELS.first.name);
  expect(placed(plan, groundLevel.id)).toEqual([...expected(GROUND_DEVICES), ["switch", "wall", "Entry"]]);
  expect(placed(plan, firstLevel.id)).toEqual(expected(FIRST_DEVICES));
  expect(warningsOf(plan)).toEqual(RULE_WARNINGS);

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
};

test(
  "fp-03, Milestone 4: open the saved trace, route it, accept it",
  { tag: "@timing" },
  async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await watchLongTasks(page);
    checks(await openTrace(page, "fp03", "m4", LEVELS.first.name));

    // The acceptance test (#194): the proposed topology, four hand edits, the pass criteria.
    await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  },
);

// The mouse trace: run by hand when the house's trace must be redone (E2E_TRACE=1, or the
// "e2e trace" workflow), it rewrites the saved trace and the engine fixture.
test(
  "fp-03, Milestone 4: trace both floors, place the devices and areas, link the stairs, save the router fixture",
  { tag: "@trace" },
  async ({ page }, testInfo) => {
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
    await page.screenshot({ path: testInfo.outputPath("fp03-m4.png") });
    testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(plan)) });
    checks(plan);
    await routed(page); // the routes are part of the saved trace
    saveTrace("fp03", "m4", await planOf(page));

    // The acceptance test (#194): the proposed topology, four hand edits, the pass criteria.
    const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
    saveFixture("fp03", finished);
  },
);
