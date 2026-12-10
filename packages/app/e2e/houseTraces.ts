import { expect, type Page } from "@playwright/test";
import type { Plan } from "@wirepath/engine";
import {
  CALIBRATION as SAMPLE_CALIBRATION,
  CHECK_MEASUREMENT as SAMPLE_CHECK,
  EXAMPLE_IMAGE,
  GARAGE,
  KITCHEN_DIVIDER,
  OPENINGS as SAMPLE_OPENINGS,
  ROOMS as SAMPLE_ROOMS,
  WALLS as SAMPLE_WALLS,
} from "./exampleHouse.ts";
import * as fp01 from "./fp01House.ts";
import * as fp02 from "./fp02House.ts";
import * as fp03 from "./fp03House.ts";
import {
  P,
  addOpenings,
  calibrate,
  driver,
  makeRooms,
  placeDevices,
  planOf,
  tool,
  traceWalls,
  type Driver,
  type M4Device,
  type Px,
  type WallChain,
} from "./m4Trace.ts";

/*
 * Each acceptance house's building traced through the UI from its image, as its measurements
 * table has it (exampleHouse.ts, fp01House.ts, fp02House.ts, fp03House.ts): the Calibration, the
 * Walls, rooms and Openings. The Milestone 4 and Milestone 5 house specs (`*-m4.e2e.ts`,
 * `*-m5.e2e.ts`) start from an empty project, trace the house with these, then place their own
 * devices and attic areas. Each returns the driver of the Level the trace ends on.
 */

const imageUrl = (file: string) => new URL(`../../../${file}`, import.meta.url).href;

/** The image pixel at a plan point, once the Underlay is calibrated. */
function pxOf(plan: Plan, mm: Px): Px {
  const u = plan.underlays[0]!;
  const c = u.calibration;
  const mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
  return { x: (mm.x - u.offset.x) / mmPerPx, y: (mm.y - u.offset.y) / mmPerPx };
}

/** The sample's detached Garage: a Rectangle room of single faces, then their partners outside (Alt: exact points). */
async function sampleGarage(page: Page, d: Driver) {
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

/** The sample house (docs/example-floorplan.png), its detached Garage included. */
export async function traceSample(page: Page): Promise<Driver> {
  const d = driver(page, EXAMPLE_IMAGE.width);
  await calibrate(page, d, imageUrl(EXAMPLE_IMAGE.file), SAMPLE_CALIBRATION, SAMPLE_CHECK);
  await traceWalls(page, d, SAMPLE_WALLS, 5);
  await makeRooms(page, d, [
    ...SAMPLE_ROOMS.map((r) => ({ room: r, at: r.at })),
    { divider: KITCHEN_DIVIDER.polyline, room: KITCHEN_DIVIDER.room },
  ]);
  await sampleGarage(page, d);
  await addOpenings(page, d, SAMPLE_OPENINGS);
  return d;
}

/**
 * docs/fp-01.png. Every partner is placed by its typed thickness (the band width the table
 * measured), not by the image-edge snap.
 */
export async function traceFp01(page: Page): Promise<Driver> {
  const chains: WallChain[] = fp01.WALLS.map((chain) => ({
    points: chain.points,
    sides: chain.points.slice(1).map((b, i) => {
      const a = chain.points[i]!;
      const far = chain.far[i]!;
      return a.y === b.y ? P(0, far > a.y ? 1 : -1) : P(far > a.x ? 1 : -1, 0);
    }),
    thicknessMm: chain.points.slice(1).map((_, i) => Math.round(fp01.thicknessMm(chain, i))),
  }));
  const d = driver(page, fp01.FP01_IMAGE.width);
  await calibrate(page, d, imageUrl(fp01.FP01_IMAGE.file), fp01.CALIBRATION, fp01.CHECK_MEASUREMENT, {
    calibration: "40'",
    check: "30'",
  });
  await traceWalls(page, d, chains);
  await makeRooms(page, d, [
    ...fp01.ROOMS.map((r) => ({ room: r, at: r.at })),
    ...fp01.DIVIDERS.map((x) => ({ divider: x.polyline, room: x.room })),
  ]);
  await addOpenings(
    page,
    d,
    fp01.OPENINGS.map((o) => ({ ...o, ...(o.leaf !== undefined ? fp01.hingeSwing(o.leaf, o.face) : {}) })),
  );
  return d;
}

/** docs/fp-02.jpg: the open-plan room first, then its dividers, then the other rooms. */
export async function traceFp02(page: Page): Promise<Driver> {
  const d = driver(page, fp02.FP02_IMAGE.width);
  await calibrate(page, d, imageUrl(fp02.FP02_IMAGE.file), fp02.CALIBRATION, fp02.CHECK_MEASUREMENT);
  await traceWalls(page, d, fp02.WALLS);
  await makeRooms(page, d, [
    { room: fp02.OPEN_PLAN, at: fp02.OPEN_PLAN.at },
    ...fp02.DIVIDERS.map((x) => ({ divider: x.polyline, room: x.room })),
    ...fp02.ROOMS.map((r) => ({ room: r, at: r.at })),
  ]);
  await addOpenings(page, d, fp02.OPENINGS);
  return d;
}

async function setLevelField(page: Page, label: string, value: string) {
  const field = page.getByRole("textbox", { name: label, exact: true });
  await field.fill(value);
  await field.press("Enter");
}

async function setAlignmentPoint(page: Page, d: Driver, image: fp03.FloorImage) {
  await page.getByRole("button", { name: "Set alignment point" }).click();
  await d.move(image.alignment);
  await expect(page.locator("[data-loupe]")).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("[data-alignment-marker]")).toBeVisible();
}

/** One floor's Walls, rooms (the first one before the dividers) and Openings. */
async function traceFloor(page: Page, d: Driver, floor: fp03.Floor) {
  const [openPlan, ...others] = floor.rooms;
  await traceWalls(page, d, floor.walls);
  await makeRooms(page, d, [
    { room: openPlan!, at: openPlan!.at },
    ...floor.dividers.map((x) => ({ divider: x.polyline, room: x.room })),
    ...others.map((r) => ({ room: r, at: r.at })),
  ]);
  await addOpenings(page, d, floor.openings);
}

/**
 * docs/fp-03.png, the two-storey house: the ground floor and its devices (`ground`), then the Level
 * above, its image calibrated and aligned over the ground floor's, and its devices (`first`).
 * Returns the First floor's driver; the First floor is the active Level.
 */
export async function traceFp03(
  page: Page,
  devices: { ground: readonly M4Device[]; first: readonly M4Device[] },
): Promise<Driver> {
  const { LEVELS, GROUND_IMAGE, FIRST_IMAGE, FP03_IMAGE } = fp03;
  const image = imageUrl(FP03_IMAGE.file);
  const ground = driver(page, FP03_IMAGE.width, 0);
  await setLevelField(page, "Ceiling height", `${LEVELS.ground.ceilingHeightMm}mm`);
  await calibrate(page, ground, image, GROUND_IMAGE.calibration, GROUND_IMAGE.check);
  await setAlignmentPoint(page, ground, GROUND_IMAGE);
  await traceFloor(page, ground, fp03.GROUND);
  await placeDevices(page, ground, devices.ground);
  await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();

  await tool(page, "Select");
  await page.getByRole("button", { name: `${LEVELS.ground.name} Level` }).click();
  await page.getByRole("menuitem", { name: /^Add Level above/ }).click();
  await setLevelField(page, "Name", LEVELS.first.name);
  await setLevelField(page, "Ceiling height", `${LEVELS.first.ceilingHeightMm}mm`);
  await setLevelField(page, "Floor thickness", `${LEVELS.first.floorThicknessMm}mm`);
  const first = driver(page, FP03_IMAGE.width, 1);
  await calibrate(page, first, image, FIRST_IMAGE.calibration, FIRST_IMAGE.check);
  await tool(page, "Select");
  await setAlignmentPoint(page, first, FIRST_IMAGE);
  await page.getByRole("button", { name: "Align to ground Level" }).click();
  await traceFloor(page, first, fp03.FIRST);
  await placeDevices(page, first, devices.first);
  return first;
}
