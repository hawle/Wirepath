import { expect, test, type Page } from "@playwright/test";
import type { Plan } from "@wirepath/engine";
import {
  CALIBRATION,
  CHECK_MEASUREMENT,
  EAVES,
  EXAMPLE_IMAGE,
  GARAGE,
  KITCHEN_DIVIDER,
  OPENINGS,
  P,
  ROOF,
  ROOMS,
  WALLS,
  type Px,
} from "./exampleHouse.ts";
import {
  addOpenings,
  addOutdoorSwitch,
  attic,
  calibrate,
  driver,
  expected,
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
import { AREAS, DEVICES, HAND_EDITS, WARNINGS } from "./sampleM4House.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";

/*
 * Milestone 4 (#193): the sample house traced again from docs/example-floorplan.png through the
 * UI, with the Milestone 4 devices and attic areas (sampleM4House.ts); the topology is the tool's
 * proposal. The finished plan is the engine fixture fixtures/m4/sample-plan.json, which the
 * router house tests route. The Milestone 2 acceptance test (acceptance.e2e.ts) stays as it is.
 */

const IMAGE = new URL(`../../../${EXAMPLE_IMAGE.file}`, import.meta.url).href;

/** The image pixel at a plan point, once the Underlay is calibrated. */
function pxOf(plan: Plan, mm: Px): Px {
  const u = plan.underlays[0]!;
  const c = u.calibration;
  const mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
  return { x: (mm.x - u.offset.x) / mmPerPx, y: (mm.y - u.offset.y) / mmPerPx };
}

/** The detached Garage: a Rectangle room of single faces, then their partners outside (Alt: exact points). */
async function garage(page: Page, d: Driver) {
  await tool(page, "Rectangle room");
  await d.drag(GARAGE.from, GARAGE.to);
  const roomType = page.getByRole("combobox", { name: "Room type" });
  await expect(roomType).toBeFocused();
  await roomType.selectOption(GARAGE.room.roomType);
  const plan = await planOf(page);
  const faces = plan.wallFaces.slice(-4);
  const xs = faces.flatMap((f) => [f.a.x, f.b.x]);
  const ys = faces.flatMap((f) => [f.a.y, f.b.y]);
  const out = GARAGE.partnerMm;
  const [x0, x1, y0, y1] = [
    Math.min(...xs) - out,
    Math.max(...xs) + out,
    Math.min(...ys) - out,
    Math.max(...ys) + out,
  ];
  await tool(page, "Wall face");
  await page.getByRole("button", { name: "Single face" }).click();
  await page.keyboard.down("Alt");
  for (const corner of [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1), P(x0, y0)])
    await d.click(pxOf(plan, corner));
  await page.keyboard.up("Alt");
  await page.keyboard.press("Escape");
  await tool(page, "Wall face");
  await page.getByRole("button", { name: "Wall pair" }).click();
}

test.use({ viewport: { width: 1600, height: 1000 } });

test("sample house, Milestone 4: trace it, place the devices and areas, save the router fixture", async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  await watchLongTasks(page);
  await newEmptyProject(page);
  const d = driver(page, EXAMPLE_IMAGE.width);
  await calibrate(page, d, IMAGE, CALIBRATION, CHECK_MEASUREMENT);
  await traceWalls(page, d, WALLS, 5);
  await makeRooms(page, d, [
    ...ROOMS.map((r) => ({ room: r, at: r.at })),
    { divider: KITCHEN_DIVIDER.polyline, room: KITCHEN_DIVIDER.room },
  ]);
  await garage(page, d);
  await addOpenings(page, d, OPENINGS);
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
