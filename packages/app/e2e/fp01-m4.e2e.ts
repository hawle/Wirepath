import { expect, test } from "@playwright/test";
import {
  CALIBRATION,
  CHECK_MEASUREMENT,
  DIVIDERS,
  EAVES,
  FP01_IMAGE,
  OPENINGS,
  P,
  ROOF,
  ROOMS,
  WALLS,
  hingeSwing,
  thicknessMm,
} from "./fp01House.ts";
import { AREAS, DEVICES, HAND_EDITS, WARNINGS } from "./fp01M4House.ts";
import { acceptance, watchLongTasks } from "./m4Acceptance.ts";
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
  traceWalls,
  warningsOf,
  type WallChain,
} from "./m4Trace.ts";

/*
 * Milestone 4 (#193): docs/fp-01.png traced again through the UI, with the Milestone 4 devices
 * and attic areas (fp01M4House.ts); the topology is the tool's proposal. The finished plan is the
 * engine fixture fixtures/m4/fp01-plan.json, which the router house tests route. The Milestone 3
 * spec (fp01.e2e.ts) stays as it is. Every partner is placed by its typed thickness (the band
 * width the Milestone 3 table measured), not by the image-edge snap.
 */

const IMAGE = new URL(`../../../${FP01_IMAGE.file}`, import.meta.url).href;

/** The Milestone 3 chains, each partner on its band's far edge, as side and thickness. */
const CHAINS: WallChain[] = WALLS.map((chain) => ({
  points: chain.points,
  sides: chain.points.slice(1).map((b, i) => {
    const a = chain.points[i]!;
    const far = chain.far[i]!;
    return a.y === b.y ? P(0, far > a.y ? 1 : -1) : P(far > a.x ? 1 : -1, 0);
  }),
  thicknessMm: chain.points.slice(1).map((_, i) => Math.round(thicknessMm(chain, i))),
}));

test.use({ viewport: { width: 1600, height: 1000 } });

test("fp-01, Milestone 4: trace it, place the devices and areas, save the router fixture", async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  await watchLongTasks(page);
  await newEmptyProject(page);
  const d = driver(page, FP01_IMAGE.width);
  await calibrate(page, d, IMAGE, CALIBRATION, CHECK_MEASUREMENT, { calibration: "40'", check: "30'" });
  await traceWalls(page, d, CHAINS);
  await makeRooms(page, d, [
    ...ROOMS.map((r) => ({ room: r, at: r.at })),
    ...DIVIDERS.map((x) => ({ divider: x.polyline, room: x.room })),
  ]);
  await addOpenings(
    page,
    d,
    OPENINGS.map((o) => ({ ...o, ...(o.leaf !== undefined ? hingeSwing(o.leaf, o.face) : {}) })),
  );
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
