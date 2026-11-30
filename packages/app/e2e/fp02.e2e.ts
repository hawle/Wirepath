import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync } from "fflate";
import { derive, serializePlan, type Plan } from "@wirepath/engine";
import {
  ATTIC_AREAS,
  CALIBRATION,
  CHECK_MEASUREMENT,
  DEVICES,
  DIVIDERS,
  EAVES,
  FP02_IMAGE,
  OPENINGS,
  OPEN_PLAN,
  P,
  ROOF,
  ROOMS,
  WALLS,
  onFace,
  type FP02Device,
  type Px,
  type RoomSpec,
  type WallChain,
} from "./fp02House.ts";
import { openStartScreen, openZip } from "./helpers.ts";

/*
 * A second floor plan, traced the way the acceptance test traces the example house: from an empty
 * project, docs/fp-02.jpg (a narrow four-bedroom house with an attached garage and a porch) goes
 * through the real UI. The image has no overall dimensions, so it is calibrated on a room's
 * label. Walls, rooms with Room dividers, doors and windows, devices, the roof, its eaves and the
 * attic areas are made with the tools; the test hook only reads the Plan back. Where everything
 * goes is the table in fp02House.ts, measured once on the image. A few corners are clicked with
 * Alt held (no snapping), where an alignment snap would pull them onto another Wall's line.
 *
 * The house is downloaded as a .zip and opened again. With FP02_EXPORT_DIR set, the download is
 * also unzipped into that folder, as a folder project to open with "Open folder", and a second
 * test zips that folder up again and opens it.
 */

const IMAGE = fileURLToPath(new URL(`../../../${FP02_IMAGE.file}`, import.meta.url));
const EXPORT_DIR = process.env.FP02_EXPORT_DIR;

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
    { px, width: FP02_IMAGE.width },
  );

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
async function nameRoom(page: Page, room: RoomSpec) {
  await expect(roomType(page)).toBeFocused();
  await roomType(page).selectOption(room.roomType);
  const field = page.getByRole("textbox", { name: "Name" });
  await field.fill(room.name);
  await field.press("Enter");
}

const catalogName = (plan: Plan, kind: "deviceTypes" | "openingTypes", id: string) =>
  plan.catalog[kind].find((t) => t.id === id)!.name;
const startsWith = (name: string) => new RegExp(`^${name.replace(/[()]/g, "\\$&")}`);

const deviceClick = (d: FP02Device) => (d.mount === "ceiling" ? d.at : onFace(d.face, d.along, 3 * d.into));

/** One wall-pair chain: click the corners; after each face, the partner's side and its typed thickness. */
async function wallChain(page: Page, chain: WallChain) {
  const corner = async (i: number) => {
    const alt = chain.noSnap?.includes(i) ?? false;
    if (alt) await page.keyboard.down("Alt");
    await click(page, chain.points[i]!);
    if (alt) await page.keyboard.up("Alt");
  };
  await corner(0);
  for (let i = 1; i < chain.points.length; i++) {
    const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
    await corner(i);
    const side = chain.sides[i - 1]!;
    await move(page, P((a.x + b.x) / 2 + side.x * 4, (a.y + b.y) / 2 + side.y * 4));
    await page.keyboard.type(`${chain.thicknessMm[i - 1]! / 10}cm`);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Escape");
}

/* ---------- The house, through the UI ---------- */

/** Load and calibrate the image; returns the check measurement's verdict as shown. */
async function calibrate(page: Page): Promise<string> {
  await page.getByLabel("Floor plan image").first().setInputFiles(IMAGE);
  await expect(page.getByLabel("A to B is")).toBeVisible();
  await drag(page, CALIBRATION.pointA, CALIBRATION.pointB);
  await page.getByLabel("A to B is").fill(`${CALIBRATION.realLengthMm / 1000}m`);
  await page.getByLabel("A to B is").press("Enter");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await drag(page, CHECK_MEASUREMENT.pointA, CHECK_MEASUREMENT.pointB);
  await page.getByLabel("Real length").fill(`${CHECK_MEASUREMENT.realLengthMm / 1000}m`);
  await page.getByLabel("Real length").press("Enter");
  const verdict = page.getByText(/% off, fine/);
  await expect(verdict).toBeVisible();
  const shown = (await verdict.textContent()) ?? "";
  await page.getByRole("button", { name: "Done" }).click();
  return shown;
}

async function traceWalls(page: Page) {
  await tool(page, "Wall face");
  await expect(page.getByRole("button", { name: "Wall pair" })).toHaveAttribute("aria-pressed", "true");
  for (const chain of WALLS) await wallChain(page, chain);
}

async function makeRooms(page: Page) {
  // The open-plan room first: before the dividers it runs from the Dining area down the Entry.
  await tool(page, "Room");
  await click(page, OPEN_PLAN.at);
  await nameRoom(page, OPEN_PLAN);
  // Each divider splits a part off it, which the divider tool selects for naming.
  for (const divider of DIVIDERS) {
    await tool(page, "Room divider");
    for (const at of divider.polyline) await click(page, at);
    await nameRoom(page, divider.room);
  }
  for (const room of ROOMS) {
    await tool(page, "Room");
    await click(page, room.at);
    await nameRoom(page, room);
  }
}

async function addOpenings(page: Page) {
  const plan = await planOf(page);
  await tool(page, "Opening");
  for (const opening of OPENINGS) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "openingTypes", opening.type)) })
      .click();
    if (opening.hinge !== undefined)
      await page.getByRole("group", { name: "Hinge" }).getByRole("button", { name: "Right" }).click();
    const at = onFace(opening.face, opening.along);
    if (opening.widthMm !== undefined) {
      await move(page, at);
      await page.keyboard.type(`${opening.widthMm / 1000}m`);
    }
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

/* ---------- What the house must be ---------- */

const bounds = (points: readonly Px[]) => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};
const counts = (values: readonly string[]) =>
  Object.fromEntries([...new Set(values)].sort().map((v) => [v, values.filter((x) => x === v).length]));
const roomsOf = (plan: Plan) => plan.spaces.filter((s) => s.kind === "room");
const sizeOf = (plan: Plan, name: string) => {
  const room = roomsOf(plan).find((r) => r.name === name)!;
  return bounds(room.kind === "room" ? room.polygon.outline : []);
};

/** What the reopened project is compared on. */
const summary = (plan: Plan) => ({
  walls: plan.walls.length,
  rooms: roomsOf(plan).length,
  openings: plan.openings.length,
  devices: plan.devices.length,
  atticAreas: plan.atticAreas.length,
  warnings: derive(plan).warnings.length,
});

function expectHouse(plan: Plan) {
  // No Warnings: every face paired, every room enclosed, every device in a room or on an outer
  // face, nothing in an Opening, the roof has eaves, the attic areas inside the building.
  expect(derive(plan).warnings).toEqual([]);

  expect(plan.underlays).toMatchObject([{ calibration: CALIBRATION, checkMeasurement: CHECK_MEASUREMENT }]);
  // Every Wall has its two faces.
  expect(plan.walls.length).toBeGreaterThan(0);
  expect(plan.walls.filter((w) => w.faceIds.length !== 2)).toEqual([]);

  const expected = [OPEN_PLAN, ...DIVIDERS.map((d) => d.room), ...ROOMS];
  expect(
    roomsOf(plan)
      .map((r) => [r.name, r.roomType])
      .sort(),
  ).toEqual(expected.map((r) => [r.name, r.roomType]).sort());
  // The calibrated edge and the labels: the Garage 3.0 x 5.6 m, Bed 1 3.4 x 3.5 m (traced 3.42 m wide).
  const garage = sizeOf(plan, "Garage");
  expect(Math.abs(garage.height - 5600)).toBeLessThan(30);
  expect(Math.abs(garage.width - 3000)).toBeLessThan(60);
  const bed1 = sizeOf(plan, "Bed 1");
  expect(Math.abs(bed1.width - 3400)).toBeLessThan(60);
  expect(Math.abs(bed1.height - 3500)).toBeLessThan(60);

  expect(counts(plan.openings.map((o) => o.type))).toEqual(counts(OPENINGS.map((o) => o.type)));
  for (const opening of OPENINGS.filter((o) => o.widthMm !== undefined)) {
    expect(plan.openings.find((o) => o.type === opening.type && o.widthMm === opening.widthMm)).toBeDefined();
  }
  expect(plan.openings.filter((o) => o.hinge === "right")).toHaveLength(
    OPENINGS.filter((o) => o.hinge === "right").length,
  );

  const placed = plan.devices.map((d) => [
    d.type,
    d.mount,
    plan.spaces.find((s) => s.id === d.spaceId)!.name,
  ]);
  expect(placed).toEqual(DEVICES.map((d) => [d.type, d.mount, d.room]));
  expect(plan.devices.filter((d) => d.type === "board")).toHaveLength(1);

  const level = plan.levels[0]!;
  expect(level.roof).toMatchObject(ROOF);
  expect(level.roof!.eaveWallFaceIds).toHaveLength(EAVES.length);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(ATTIC_AREAS.map((a) => a.kind));
}

/* ---------- Export ---------- */

/** Unzip a downloaded project into an empty folder. */
function unzipInto(zip: string, folder: string) {
  mkdirSync(folder, { recursive: true });
  if (readdirSync(folder).length > 0) throw new Error(`${folder} is not empty`);
  for (const [path, bytes] of Object.entries(unzipSync(readFileSync(zip)))) {
    if (path.endsWith("/")) {
      mkdirSync(join(folder, path), { recursive: true });
      continue;
    }
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), bytes);
  }
}

/** Every file under a folder, as a .zip the file picker would give. */
function zipFolder(folder: string) {
  const files: Record<string, Uint8Array> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else files[relative(folder, path)] = readFileSync(path);
    }
  };
  walk(folder);
  return { name: "fp-02.zip", mimeType: "application/zip", buffer: Buffer.from(zipSync(files)) };
}

// A tall window, so the fitted plan is drawn at about 1.4 screen pixels per image pixel. In a
// 1500 x 2400 one the 10 px snap radius is about 14 cm on this plan, and a corner clicked on one
// face of a 9 cm Wall snaps to the other face's end instead.
test.use({ viewport: { width: 2400, height: 3600 } });

test.describe.serial("fp-02: trace a second floor plan from an empty project", () => {
  test.describe.configure({ timeout: 180_000 });

  test("trace it, download the .zip and open it again", async ({ page }, testInfo) => {
    await openStartScreen(page);
    await page.getByRole("button", { name: "Empty" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();

    const verdict = await calibrate(page);
    testInfo.annotations.push({ type: "check measurement", description: verdict });
    await traceWalls(page);
    await makeRooms(page);
    await addOpenings(page);
    await placeDevices(page);
    await attic(page);

    const built = await planOf(page);
    if (process.env.PLAN_OUT) (await import("node:fs")).writeFileSync(process.env.PLAN_OUT, JSON.stringify(built));
    await page.screenshot({ path: testInfo.outputPath("fp02.png") });
    testInfo.annotations.push({ type: "counts", description: JSON.stringify(summary(built)) });
    expectHouse(built);

    // A Snapshot, so the project has one, then the download.
    await page.getByRole("button", { name: "Snapshots" }).click();
    const popover = page.getByRole("dialog", { name: "Snapshots" });
    await popover.getByRole("textbox", { name: "Snapshot name" }).fill("traced");
    await popover.getByRole("button", { name: "Save Snapshot" }).click();
    await expect(popover.getByRole("listitem")).toContainText("traced");
    await page.keyboard.press("Escape");
    const withSnapshot = await planOf(page);

    await page.getByRole("button", { name: /Untitled project/ }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: /^Download \.zip/ }).click();
    const file = testInfo.outputPath("fp-02.zip");
    await (await download).saveAs(file);
    if (EXPORT_DIR !== undefined) unzipInto(file, EXPORT_DIR);

    await test.step("open the downloaded .zip again", async () => {
      await page.getByRole("button", { name: /Untitled project/ }).click();
      await page.getByRole("menuitem", { name: "Close project" }).click();
      await expect(page.getByRole("heading", { name: "New project" })).toBeVisible();
      await openZip(page, file);
      await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
      const reopened = await planOf(page);
      expect(text(reopened)).toBe(text(withSnapshot));
      expect(summary(reopened)).toEqual(summary(built));
      await expect(page.locator("image[data-underlay]")).toBeVisible();
    });
  });

  test("the exported folder opens as a project", async ({ page }) => {
    test.skip(EXPORT_DIR === undefined, "set FP02_EXPORT_DIR to export the folder project");
    const zip = zipFolder(EXPORT_DIR!);
    const plan = JSON.parse(readFileSync(join(EXPORT_DIR!, "plan.json"), "utf8")) as Plan;
    await openStartScreen(page);
    await openZip(page, zip);
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    const opened = await planOf(page);
    expect(summary(opened)).toEqual(summary(plan));
    expect(summary(opened).warnings).toBe(0);
    await expect(page.locator("image[data-underlay]")).toBeVisible();
  });
});
