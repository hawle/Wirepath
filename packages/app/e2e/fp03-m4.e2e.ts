import { expect, test, type Page } from "@playwright/test";
import {
  EAVES,
  FIRST,
  FIRST_IMAGE,
  FP03_IMAGE,
  GROUND,
  GROUND_IMAGE,
  LEVELS,
  ROOF,
  type Floor,
  type FloorImage,
} from "./fp03House.ts";
import { AREAS, FIRST_DEVICES, GROUND_DEVICES, STAIRS_LINKS, HAND_EDITS, WARNINGS } from "./fp03M4House.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";
import {
  addOpenings,
  addOutdoorSwitch,
  attic,
  calibrate,
  driver,
  expected,
  linkSwitches,
  makeRooms,
  newEmptyProject,
  placeDevices,
  placed,
  planOf,
  saveFixture,
  summary,
  tool,
  traceWalls,
  warningsOf,
  type Driver,
} from "./m4Trace.ts";

/*
 * Milestone 4 (#193): docs/fp-03.png, the two-storey house, traced again through the UI the way
 * the Milestone 3 spec (fp03.e2e.ts, unchanged) does, with the Milestone 4 devices of both floors
 * and the attic areas on the First floor (fp03M4House.ts). The topology is the tool's proposal,
 * plus the one link the device rule asks for that a proposal cannot make: the stairs' switches,
 * one per Level, switch both stair lights. The finished plan is the engine fixture
 * fixtures/m4/fp03-plan.json, which the router house tests route.
 */

const IMAGE = new URL(`../../../${FP03_IMAGE.file}`, import.meta.url).href;

async function setLevelField(page: Page, label: string, value: string) {
  const field = page.getByRole("textbox", { name: label, exact: true });
  await field.fill(value);
  await field.press("Enter");
}

async function setAlignmentPoint(page: Page, d: Driver, image: FloorImage) {
  await page.getByRole("button", { name: "Set alignment point" }).click();
  await d.move(image.alignment);
  await expect(page.locator("[data-loupe]")).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("[data-alignment-marker]")).toBeVisible();
}

/** One floor's Walls, rooms (the first one before the dividers) and Openings. */
async function traceFloor(page: Page, d: Driver, floor: Floor) {
  const [openPlan, ...others] = floor.rooms;
  await traceWalls(page, d, floor.walls);
  await makeRooms(page, d, [
    { room: openPlan!, at: openPlan!.at },
    ...floor.dividers.map((x) => ({ divider: x.polyline, room: x.room })),
    ...others.map((r) => ({ room: r, at: r.at })),
  ]);
  await addOpenings(page, d, floor.openings);
}

const levelNamed = (plan: Awaited<ReturnType<typeof planOf>>, name: string) =>
  plan.levels.find((l) => l.name === name)!;

// A wide window for the wide plan, as the Milestone 3 spec has it.
test.use({ viewport: { width: 2400, height: 1400 } });

test("fp-03, Milestone 4: trace both floors, place the devices and areas, link the stairs, save the router fixture", async ({
  page,
}, testInfo) => {
  test.setTimeout(360_000);
  await watchLongTasks(page);
  await newEmptyProject(page);

  const ground = driver(page, FP03_IMAGE.width, 0);
  await setLevelField(page, "Ceiling height", `${LEVELS.ground.ceilingHeightMm}mm`);
  await calibrate(page, ground, IMAGE, GROUND_IMAGE.calibration, GROUND_IMAGE.check);
  await setAlignmentPoint(page, ground, GROUND_IMAGE);
  await traceFloor(page, ground, GROUND);
  await placeDevices(page, ground, GROUND_DEVICES);
  await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();

  // The Level above, its image calibrated and aligned over the ground floor's before tracing.
  await tool(page, "Select");
  await page.getByRole("button", { name: `${LEVELS.ground.name} Level` }).click();
  await page.getByRole("menuitem", { name: /^Add Level above/ }).click();
  await setLevelField(page, "Name", LEVELS.first.name);
  await setLevelField(page, "Ceiling height", `${LEVELS.first.ceilingHeightMm}mm`);
  await setLevelField(page, "Floor thickness", `${LEVELS.first.floorThicknessMm}mm`);
  const first = driver(page, FP03_IMAGE.width, 1);
  await calibrate(page, first, IMAGE, FIRST_IMAGE.calibration, FIRST_IMAGE.check);
  await tool(page, "Select");
  await setAlignmentPoint(page, first, FIRST_IMAGE);
  await page.getByRole("button", { name: "Align to ground Level" }).click();
  await traceFloor(page, first, FIRST);
  await placeDevices(page, first, FIRST_DEVICES);
  await attic(page, first, ROOF, EAVES, AREAS);

  // Two-way across the Levels: each stairs switch turns on the other floor's stair light too.
  await linkSwitches(page, /^Edit L\d+\b.*Living\/Bath/, STAIRS_LINKS);

  // The outdoor light's switch, with Add switch: inside, beside the entrance door nearest it.
  expect(await addOutdoorSwitch(page)).toMatch(/^Switch added in Entry, /);

  const plan = await planOf(page);
  await page.screenshot({ path: testInfo.outputPath("fp03-m4.png") });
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

  // The acceptance test (#194): the proposed topology, four hand edits, the pass criteria.
  const finished = await acceptance(page, testInfo, HAND_EDITS, WARNINGS);
  saveFixture("fp03", finished);
});
