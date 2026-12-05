import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serializePlan, type Plan } from "@wirepath/engine";
import {
  ATTIC_AREAS,
  CALIBRATION,
  CHECK_MEASUREMENT,
  DEVICES,
  DIVIDERS,
  EAVES,
  FACE,
  FP01_IMAGE,
  MM_PER_PX,
  OPENINGS,
  P,
  ROOF,
  ROOMS,
  WALLS,
  hingeSwing,
  onFace,
  thicknessMm,
  type Fp01Device,
  type Fp01Opening,
  type Px,
  type WallChain,
} from "./fp01House.ts";
import {
  acceptSplit,
  buildingWarnings,
  openStartScreen,
  only2d,
  openZip,
  statusBar,
  openInspector,
  routed,
} from "./helpers.ts";

/*
 * A second floor plan through the shipped editor: docs/fp-01.png, a 40' x 30' three-bedroom house
 * drawn in imperial units. From an empty project: load the image, calibrate it on the 40'
 * dimension line (typed as 40' and 30': imperial input becomes whole mm) and check it on the 30' one, trace
 * every Wall with wall-pair mode snapping the partner to the image's band edge, make the rooms and
 * split the open-plan space with Room dividers, add the doors and windows, place devices, set the
 * roof, its eaves and attic areas. Then download the .zip, close, open the .zip again: the same Plan.
 * The test hook only reads the Plan back; every change is made with the tools. Where everything goes
 * is the table in fp01House.ts, measured once on the image.
 *
 * FP01_ZIP=<path> also copies the downloaded .zip there (to hand it out as a folder project).
 */

const IMAGE = fileURLToPath(new URL(`../../../${FP01_IMAGE.file}`, import.meta.url));

/* ---------- Driving the canvas ---------- */

/** The screen point of an image pixel: through the Underlay's placement and the plan group's matrix. */
const screenOf = (page: Page, px: Px) =>
  page.evaluate(
    ({ px, width }) => {
      const svg = document.querySelector('svg[role="img"][aria-label$=" plan"]')!;
      const m = /matrix\(([^)]+)\)/
        .exec(svg.querySelector(":scope > g")!.getAttribute("transform")!)![1]!
        .split(/[ ,]+/)
        .map(Number);
      const box = svg.getBoundingClientRect();
      const u = window.__wirepath!.plan()!.underlays[0];
      // Before the Calibration the image is drawn 10 m wide from the origin.
      let mmPerPx = 10_000 / width;
      let offset = { x: 0, y: 0 };
      if (u !== undefined) {
        const c = u.calibration;
        mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
        offset = u.offset;
      }
      const mm = { x: offset.x + px.x * mmPerPx, y: offset.y + px.y * mmPerPx };
      return { x: box.left + mm.x * m[0]! + m[4]!, y: box.top + mm.y * m[3]! + m[5]! };
    },
    { px, width: FP01_IMAGE.width },
  );

/** The image pixel at a plan point, once the Underlay is calibrated. */
function pxOf(plan: Plan, mm: Px): Px {
  const u = plan.underlays[0]!;
  const c = u.calibration;
  const mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
  return { x: (mm.x - u.offset.x) / mmPerPx, y: (mm.y - u.offset.y) / mmPerPx };
}

const planOf = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);
const text = (plan: Plan) => serializePlan(plan);

async function move(page: Page, px: Px) {
  const s = await screenOf(page, px);
  await page.mouse.move(s.x, s.y, { steps: 3 });
}
async function click(page: Page, px: Px) {
  await move(page, px);
  await page.mouse.down();
  await page.mouse.up();
}
async function drag(page: Page, from: Px, to: Px) {
  await move(page, from);
  await page.mouse.down();
  await move(page, P((from.x + to.x) / 2, (from.y + to.y) / 2));
  await move(page, to);
  await page.mouse.up();
}

const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const roomType = (page: Page) => page.getByRole("combobox", { name: "Room type" });
async function rename(page: Page, name: string) {
  const field = page.getByRole("textbox", { name: "Name" });
  await field.fill(name);
  await field.press("Enter");
}

const catalogName = (plan: Plan, kind: "deviceTypes" | "openingTypes", id: string) =>
  plan.catalog[kind].find((t) => t.id === id)!.name;
const startsWith = (name: string) => new RegExp(`^${name.replace(/[()]/g, "\\$&")}`);

const deviceClick = (d: Fp01Device) => (d.mount === "ceiling" ? d.at : onFace(d.face, d.along, 3 * d.into));

/** Whether the status bar shows `label` within a moment. */
const shows = (page: Page, label: string) =>
  expect(statusBar(page))
    .toContainText(label, { timeout: 1500 })
    .then(
      () => true,
      () => false,
    );

/**
 * One wall-pair chain: click the corners; after each face, move the cursor onto the far edge of
 * the wall band and click when it snaps to it ("Image edge"). Where it does not snap, type the
 * band's thickness instead, and note it on the test.
 */
async function wallChain(page: Page, chain: WallChain, testInfo: TestInfo) {
  await click(page, chain.points[0]!);
  for (let i = 1; i < chain.points.length; i++) {
    const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
    await click(page, b);
    const middle = P((a.x + b.x) / 2, (a.y + b.y) / 2);
    const far = chain.far[i - 1]!;
    await move(page, a.y === b.y ? P(middle.x, far) : P(far, middle.y));
    if (await shows(page, "Image edge")) {
      await page.mouse.down();
      await page.mouse.up();
    } else {
      testInfo.annotations.push({
        type: "typed thickness",
        description: `${chain.name}, face ${i}: no image-edge snap, ${(await statusBar(page).textContent()) ?? ""}`,
      });
      await page.keyboard.type(`${Math.round(thicknessMm(chain, i - 1))}mm`);
      await page.keyboard.press("Enter");
    }
  }
  await page.keyboard.press("Escape");
}

/* ---------- The house, through the UI ---------- */

async function calibrate(page: Page) {
  await page.getByLabel("Floor plan image").first().setInputFiles(IMAGE);
  await expect(page.getByLabel("A to B is")).toBeVisible();
  await drag(page, CALIBRATION.pointA, CALIBRATION.pointB);
  // The 40' dimension line, typed in feet: the app converts it to 12192 mm.
  await page.getByLabel("A to B is").fill("40'");
  await page.getByLabel("A to B is").press("Enter");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await drag(page, CHECK_MEASUREMENT.pointA, CHECK_MEASUREMENT.pointB);
  await page.getByLabel("Real length").fill("30'");
  await page.getByLabel("Real length").press("Enter");
  await expect(page.getByText(/% off, fine/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
}

async function traceWalls(page: Page, testInfo: TestInfo) {
  await tool(page, "Wall face");
  await expect(page.getByRole("button", { name: "Wall pair" })).toHaveAttribute("aria-pressed", "true");
  for (const chain of WALLS) await wallChain(page, chain, testInfo);
}

async function makeRooms(page: Page) {
  for (const room of ROOMS) {
    await tool(page, "Room");
    await click(page, room.at);
    await expect(roomType(page)).toBeFocused();
    await roomType(page).selectOption(room.roomType);
    await rename(page, room.name);
  }
  for (const divider of DIVIDERS) {
    await tool(page, "Room divider");
    for (const at of divider.polyline) await click(page, at);
    await acceptSplit(page);
    await expect(roomType(page)).toBeFocused();
    await roomType(page).selectOption(divider.room.roomType);
    await rename(page, divider.room.name);
  }
}

async function addOpenings(page: Page) {
  const plan = await planOf(page);
  await tool(page, "Opening");
  for (const opening of OPENINGS) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "openingTypes", opening.type)) })
      .click();
    if (opening.leaf !== undefined) {
      const { hinge, swing } = hingeSwing(opening.leaf, opening.face);
      await page
        .getByRole("group", { name: "Hinge" })
        .getByRole("button", { name: hinge === "left" ? "Left" : "Right" })
        .click();
      await page
        .getByRole("group", { name: "Swing" })
        .getByRole("button", { name: swing === "face" ? "This face" : "Far face" })
        .click();
    }
    const at = onFace(opening.face, opening.along);
    await move(page, at);
    await page.keyboard.type(`${opening.widthMm / 10}cm`);
    await click(page, at);
  }
}

async function placeDevices(page: Page) {
  const plan = await planOf(page);
  await tool(page, "Device");
  for (const device of DEVICES) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "deviceTypes", device.type)) })
      .click();
    await click(page, deviceClick(device));
  }
  await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();
}

const AREA_TOOL = { trunk: "Trunk area", avoid: "Avoid area", "keep-out": "Keep-out area" } as const;

async function attic(page: Page) {
  await tool(page, "Select");
  await page.keyboard.press("PageUp");
  await expect(page.getByRole("button", { name: "Trunk area", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add roof" }).click();
  await page.getByRole("combobox", { name: "Roof" }).selectOption(ROOF.kind);
  await page.getByRole("textbox", { name: "Pitch" }).fill(String(ROOF.pitchDegrees));
  await page.getByRole("textbox", { name: "Pitch" }).press("Enter");
  await page.getByRole("textbox", { name: "Knee wall height" }).fill(`${ROOF.kneeWallMm / 10}cm`);
  await page.getByRole("textbox", { name: "Knee wall height" }).press("Enter");
  await page.getByRole("button", { name: "Pick" }).click();
  for (const eave of EAVES) await click(page, onFace(eave.face, eave.along));
  await expect(page.getByText(`${EAVES.length} marked`)).toBeVisible();

  for (const [i, area] of ATTIC_AREAS.entries()) {
    await tool(page, AREA_TOOL[area.kind]);
    if (i === 0) {
      for (const at of area.polygon) await click(page, at);
      await page.keyboard.press("Enter");
    } else {
      await drag(page, area.polygon[0]!, area.polygon[2]!);
    }
  }
  await tool(page, "Select");
  await page.keyboard.press("PageDown");
}

async function buildHouse(page: Page, testInfo: TestInfo) {
  await calibrate(page);
  await traceWalls(page, testInfo);
  await makeRooms(page);
  await addOpenings(page);
  await placeDevices(page);
  await attic(page);
}

/* ---------- What the house must be ---------- */

const bounds = (points: readonly Px[]) => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};

/** The Plan's Opening for a row of the table: same type and width, on its face line, centred on its gap. */
function openingFor(plan: Plan, o: Fp01Opening) {
  return plan.openings.find((p) => {
    if (p.type !== o.type || p.widthMm !== o.widthMm) return false;
    const face = plan.wallFaces.find((f) => f.id === p.wallFaceId)!;
    const [a, b] = [pxOf(plan, face.a), pxOf(plan, face.b)];
    const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
    const t = (p.offsetMm + p.widthMm / 2) / length;
    const mid = P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    const [line, along] = o.face.axis === "h" ? [mid.y, mid.x] : [mid.x, mid.y];
    return Math.abs(line - o.face.line) < 2 && Math.abs(along - o.along) < 15;
  });
}

/** What the house is: counts, for the reopened .zip. */
const summary = (plan: Plan) => ({
  walls: plan.walls.length,
  rooms: plan.spaces.filter((s) => s.kind === "room").length,
  openings: plan.openings.length,
  devices: plan.devices.length,
  atticAreas: plan.atticAreas.length,
  warnings: buildingWarnings(plan).length,
});

function expectHouse(plan: Plan) {
  // No Warnings: every face paired, every room enclosed, every device in a room or outside on an
  // outer face, nothing in an Opening, the roof has eaves, the attic areas inside the building.
  expect(buildingWarnings(plan).map((w) => `${w.ruleId}: ${w.message}`)).toEqual([]);

  expect(plan.underlays).toMatchObject([{ calibration: CALIBRATION, checkMeasurement: CHECK_MEASUREMENT }]);

  // A Wall per face of the chains, every one with two faces.
  const chainFaces = WALLS.reduce((n, chain) => n + chain.points.length - 1, 0);
  expect(plan.walls).toHaveLength(chainFaces);
  expect(plan.walls.every((w) => w.faceIds.length === 2)).toBe(true);

  const rooms = plan.spaces.filter((s) => s.kind === "room");
  const expected = [...ROOMS, ...DIVIDERS.map((d) => d.room)];
  expect(rooms.map((r) => [r.name, r.roomType]).sort()).toEqual(
    expected.map((r) => [r.name, r.roomType]).sort(),
  );
  // Bedroom #2 is the band edges apart: 369 x 498 px, about 2.76 x 3.72 m (its label says 9'-0" x 12'-0").
  const bedroom2 = rooms.find((r) => r.name === "Bedroom #2")!;
  const size = bounds(bedroom2.kind === "room" ? bedroom2.polygon.outline : []);
  expect(Math.abs(size.width - (FACE.bedroom2 - FACE.left) * MM_PER_PX)).toBeLessThan(30);
  expect(Math.abs(size.height - (FACE.hall - FACE.top) * MM_PER_PX)).toBeLessThan(30);

  // Every Opening of the table, on its face at its gap, with the door leaf the image draws.
  expect(plan.openings).toHaveLength(OPENINGS.length);
  for (const o of OPENINGS) {
    const placed = openingFor(plan, o);
    expect(placed, `${o.type} ${o.name}`).toBeDefined();
    if (o.leaf !== undefined) expect(placed, `${o.name} door`).toMatchObject(hingeSwing(o.leaf, o.face));
  }

  // One main board, each device in its room (exterior ones Outdoor).
  expect(plan.devices.filter((d) => d.type === "board")).toHaveLength(1);
  const placed = plan.devices.map((d) => [
    d.type,
    d.mount,
    plan.spaces.find((s) => s.id === d.spaceId)!.name,
  ]);
  expect(placed).toEqual(DEVICES.map((d) => [d.type, d.mount, d.room]));

  const level = plan.levels[0]!;
  expect(level.roof).toMatchObject(ROOF);
  expect(level.roof!.eaveWallFaceIds).toHaveLength(EAVES.length);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(ATTIC_AREAS.map((a) => a.kind));
}

test.use({ viewport: { width: 1600, height: 1000 } });

test.describe("fp-01: trace a 40' x 30' imperial floor plan from an empty project", () => {
  test.describe.configure({ timeout: 240_000 });

  test("build it, download the .zip, open the .zip again", async ({ page }, testInfo) => {
    await openStartScreen(page);
    await page.getByRole("button", { name: "New project", exact: true }).click();
    await page.getByRole("menuitem", { name: "Empty" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);
    await only2d(page);

    await buildHouse(page, testInfo);
    await routed(page);
    const built = await planOf(page);
    await page.screenshot({ path: testInfo.outputPath("fp01.png") });
    const check = built.underlays[0]!.checkMeasurement!;
    const checkPx = Math.hypot(check.pointB.x - check.pointA.x, check.pointB.y - check.pointA.y);
    testInfo.annotations.push(
      { type: "counts", description: JSON.stringify(summary(built)) },
      {
        type: "check measurement",
        description: `${((Math.abs(checkPx * MM_PER_PX - check.realLengthMm) / check.realLengthMm) * 100).toFixed(2)} % off`,
      },
    );
    for (const note of testInfo.annotations) console.log(`${note.type}: ${note.description}`);
    expectHouse(built);

    await page.getByRole("button", { name: /Untitled project/ }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: /^Download \.zip/ }).click();
    const file = testInfo.outputPath("fp-01.zip");
    await (await download).saveAs(file);
    if (process.env.FP01_ZIP) copyFileSync(file, process.env.FP01_ZIP);

    // The .zip opens again with the same Plan and its image.
    await page.getByRole("button", { name: /Untitled project/ }).click();
    await page.getByRole("menuitem", { name: "Close project" }).click();
    await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
    await openZip(page, file);
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);
    await routed(page);
    const reopened = await planOf(page);
    expect(summary(reopened)).toEqual(summary(built));
    expect(text(reopened)).toBe(text(built));
    await expect(page.locator("image[data-underlay]")).toBeVisible();
  });
});
