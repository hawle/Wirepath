import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, zipSync } from "fflate";
import { serializePlan, type Plan } from "@wirepath/engine";
import {
  ATTIC_AREAS,
  EAVES,
  FIRST,
  FIRST_IMAGE,
  FP03_IMAGE,
  GROUND,
  GROUND_IMAGE,
  LEVELS,
  P,
  ROOF,
  onFace,
  type Device,
  type Floor,
  type FloorImage,
  type Px,
  type RoomSpec,
  type WallChain,
} from "./fp03House.ts";
import { acceptSplit, buildingWarnings, only2d, openStartScreen, openZip, openInspector } from "./helpers.ts";

/*
 * A two-storey house, traced the way fp02.e2e.ts traces a single-storey one: from an empty
 * project, docs/fp-03.png (the ground floor on the left half of the image, the first floor on
 * the right) goes through the real UI. The same image is the Underlay of both Levels, calibrated
 * on each. Each image gets an Alignment point on the stairs' corner, and the first floor's image
 * is moved over the ground floor's with the "Align to ground Level" button before the first floor
 * is traced. Walls, rooms with Room dividers, doors and windows and devices of both floors, and
 * the roof, its eaves and the attic areas on the top Level are made with the tools; the test hook
 * only reads the Plan back. Where everything goes is the table in fp03House.ts, measured once on
 * the image. Every corner is clicked with snapping on, in a window where one image pixel is about
 * one screen pixel: the 10 px snap radius is then about 14 cm, more than the 9 cm inner Walls.
 *
 * The house is downloaded as a .zip and opened again. With FP03_EXPORT_DIR set, the download is
 * also unzipped into that folder, as a folder project to open with "Open folder", and a second
 * test zips that folder up again and opens it.
 */

const IMAGE = fileURLToPath(new URL(`../../../${FP03_IMAGE.file}`, import.meta.url));
const EXPORT_DIR = process.env.FP03_EXPORT_DIR;

type Which = "ground" | "first";

/* ---------- Driving the canvas ---------- */

/** The screen point of an image pixel of a Level's image: through its placement and the plan group's matrix. */
const screenOf = (page: Page, which: Which, px: Px) =>
  page.evaluate(
    ({ which, px, width }) => {
      const svg = document.querySelector('svg[role="img"][aria-label$=" plan"]')!;
      const m = /matrix\(([^)]+)\)/
        .exec(svg.querySelector(":scope > g")!.getAttribute("transform")!)![1]!
        .split(/[ ,]+/)
        .map(Number);
      const box = svg.getBoundingClientRect();
      const plan = window.__wirepath!.plan()!;
      const sorted = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
      const level = sorted[which === "ground" ? 0 : 1]!;
      const u = plan.underlays.find((u) => u.levelId === level.id);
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
    { which, px, width: FP03_IMAGE.width },
  );

const planOf = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);
const text = (plan: Plan) => serializePlan(plan);

/** A drawing session on one floor: its clicks go to that floor's image pixels. */
function floorDriver(page: Page, which: Which) {
  async function move(px: Px) {
    const s = await screenOf(page, which, px);
    await page.mouse.move(s.x, s.y, { steps: 3 });
  }
  async function click(px: Px) {
    await move(px);
    await page.mouse.down();
    await page.mouse.up();
  }
  async function drag(from: Px, to: Px) {
    await move(from);
    await page.mouse.down();
    await move(P((from.x + to.x) / 2, (from.y + to.y) / 2));
    await move(to);
    await page.mouse.up();
  }
  return { move, click, drag };
}
type Driver = ReturnType<typeof floorDriver>;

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

const deviceClick = (d: Device) => (d.mount === "ceiling" ? d.at : onFace(d.face, d.along, 3 * d.into));

/** One wall-pair chain: click the corners; after each face, the partner's side and its typed thickness. */
async function wallChain(page: Page, d: Driver, chain: WallChain) {
  await d.click(chain.points[0]!);
  for (let i = 1; i < chain.points.length; i++) {
    const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
    await d.click(b);
    const side = chain.sides[i - 1]!;
    await d.move(P((a.x + b.x) / 2 + side.x * 4, (a.y + b.y) / 2 + side.y * 4));
    await page.keyboard.type(`${chain.thicknessMm[i - 1]! / 10}cm`);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Escape");
}

/* ---------- The house, through the UI ---------- */

/** Load the image on the active Level and calibrate it; returns the check measurement's verdict as shown. */
async function calibrate(page: Page, which: Which, image: FloorImage): Promise<string> {
  const d = floorDriver(page, which);
  await page.getByLabel("Floor plan image").first().setInputFiles(IMAGE);
  await expect(page.getByLabel("A to B is")).toBeVisible();
  await d.drag(image.calibration.pointA, image.calibration.pointB);
  await page.getByLabel("A to B is").fill(`${image.calibration.realLengthMm / 1000}m`);
  await page.getByLabel("A to B is").press("Enter");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await d.drag(image.check.pointA, image.check.pointB);
  await page.getByLabel("Real length").fill(`${image.check.realLengthMm / 1000}m`);
  await page.getByLabel("Real length").press("Enter");
  const verdict = page.getByText(/% off, fine/);
  await expect(verdict).toBeVisible();
  const shown = (await verdict.textContent()) ?? "";
  await page.getByRole("button", { name: "Done" }).click();
  return shown;
}

/** Click the Alignment point on the active Level's image, with the loupe under the pointer. */
async function setAlignmentPoint(page: Page, which: Which, image: FloorImage) {
  await page.getByRole("button", { name: "Set alignment point" }).click();
  const d = floorDriver(page, which);
  await d.move(image.alignment);
  await expect(page.locator("[data-loupe]")).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("[data-alignment-marker]")).toBeVisible();
}

async function traceWalls(page: Page, d: Driver, floor: Floor) {
  await tool(page, "Wall face");
  await expect(page.getByRole("button", { name: "Wall pair" })).toHaveAttribute("aria-pressed", "true");
  for (const chain of floor.walls) await wallChain(page, d, chain);
}

async function makeRooms(page: Page, d: Driver, floor: Floor) {
  // The first room is the big open one, made before the dividers: each divider splits a part off
  // it, which the divider tool selects for naming.
  const [openPlan, ...others] = floor.rooms;
  await tool(page, "Room");
  await d.click(openPlan!.at);
  await nameRoom(page, openPlan!);
  for (const divider of floor.dividers) {
    await tool(page, "Room divider");
    for (const at of divider.polyline) await d.click(at);
    await acceptSplit(page);
    await nameRoom(page, divider.room);
  }
  for (const room of others) {
    await tool(page, "Room");
    await d.click(room.at);
    await nameRoom(page, room);
  }
}

async function addOpenings(page: Page, d: Driver, floor: Floor) {
  const plan = await planOf(page);
  await tool(page, "Opening");
  for (const opening of floor.openings) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "openingTypes", opening.type)) })
      .click();
    const at = onFace(opening.face, opening.along);
    if (opening.widthMm !== undefined) {
      await d.move(at);
      await page.keyboard.type(`${opening.widthMm / 1000}m`);
    }
    await d.click(at);
  }
}

async function placeDevices(page: Page, d: Driver, floor: Floor) {
  const plan = await planOf(page);
  await tool(page, "Device");
  for (const device of floor.devices) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "deviceTypes", device.type)) })
      .click();
    await d.click(deviceClick(device));
  }
}

const AREA_TOOL = { trunk: "Trunk area", avoid: "Avoid area", "keep-out": "Keep-out area" } as const;

async function attic(page: Page, d: Driver) {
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
  for (const eave of EAVES) await d.click(onFace(eave.face, eave.along));
  await expect(page.getByText(`${EAVES.length} marked`)).toBeVisible();

  for (const [i, area] of ATTIC_AREAS.entries()) {
    await tool(page, AREA_TOOL[area.kind]);
    if (i === 0) {
      for (const at of area.polygon) await d.click(at);
      await page.keyboard.press("Enter");
    } else {
      await d.drag(area.polygon[0]!, area.polygon[2]!);
    }
  }
  await tool(page, "Select");
  await page.keyboard.press("PageDown");
}

/** The Level section of the inspector (nothing selected, Select tool): a length field by its label. */
async function setLevelField(page: Page, label: string, value: string) {
  const field = page.getByRole("textbox", { name: label, exact: true });
  await field.fill(value);
  await field.press("Enter");
}

/** Add the Level above the ground floor, name it and size it; it becomes the active Level. */
async function addFirstFloor(page: Page) {
  await tool(page, "Select");
  await page.getByRole("button", { name: `${LEVELS.ground.name} Level` }).click();
  await page.getByRole("menuitem", { name: /^Add Level above/ }).click();
  await setLevelField(page, "Name", LEVELS.first.name);
  await setLevelField(page, "Ceiling height", `${LEVELS.first.ceilingHeightMm / 1000}m`);
  await setLevelField(page, "Floor thickness", `${LEVELS.first.floorThicknessMm / 10}cm`);
}

/* ---------- What the house must be ---------- */

const counts = (values: readonly string[]) =>
  Object.fromEntries([...new Set(values)].sort().map((v) => [v, values.filter((x) => x === v).length]));
const roomsOf = (plan: Plan) => plan.spaces.filter((s) => s.kind === "room");
const levelOf = (plan: Plan, name: string) => plan.levels.find((l) => l.name === name)!;
const sizeOf = (plan: Plan, levelId: string, name: string) => {
  const room = roomsOf(plan).find((r) => r.levelId === levelId && r.name === name)!;
  const xs = (room.kind === "room" ? room.polygon.outline : []).map((p) => p.x);
  const ys = (room.kind === "room" ? room.polygon.outline : []).map((p) => p.y);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};

/** What the reopened project is compared on. */
const summary = (plan: Plan) => ({
  levels: plan.levels.length,
  walls: plan.walls.length,
  rooms: roomsOf(plan).length,
  openings: plan.openings.length,
  devices: plan.devices.length,
  atticAreas: plan.atticAreas.length,
  warnings: buildingWarnings(plan).length,
});

const floors = [
  { name: LEVELS.ground.name, floor: GROUND },
  { name: LEVELS.first.name, floor: FIRST },
] as const;

function expectHouse(plan: Plan) {
  // No Warnings: every face paired, every room enclosed, every device in a room or on an outer
  // face, nothing in an Opening, the roof has eaves, the attic areas inside the building.
  expect(buildingWarnings(plan)).toEqual([]);

  expect(plan.levels.map((l) => l.name).sort()).toEqual(floors.map((f) => f.name).sort());
  const ground = levelOf(plan, LEVELS.ground.name);
  const first = levelOf(plan, LEVELS.first.name);
  expect(ground.ceilingHeightMm).toBe(LEVELS.ground.ceilingHeightMm);
  expect(first.ceilingHeightMm).toBe(LEVELS.first.ceilingHeightMm);
  // The first floor stands on the ground floor's ceiling plus its Floor thickness.
  expect(first.elevationMm).toBe(
    ground.elevationMm + LEVELS.ground.ceilingHeightMm + LEVELS.first.floorThicknessMm,
  );

  // The same image on both Levels, each calibrated, checked, and with its Alignment point.
  const underlay = (levelId: string) => plan.underlays.find((u) => u.levelId === levelId)!;
  expect(underlay(ground.id)).toMatchObject({
    calibration: GROUND_IMAGE.calibration,
    checkMeasurement: GROUND_IMAGE.check,
    alignmentPoint: GROUND_IMAGE.alignment,
  });
  expect(underlay(first.id)).toMatchObject({
    calibration: FIRST_IMAGE.calibration,
    checkMeasurement: FIRST_IMAGE.check,
    alignmentPoint: FIRST_IMAGE.alignment,
  });
  expect(underlay(first.id).file).toBe(underlay(ground.id).file);

  // Aligned: the two Alignment points lie on the same plan point (within a pixel's rounding).
  const planPoint = (levelId: string, image: FloorImage) => {
    const u = underlay(levelId);
    const c = u.calibration;
    const mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
    return { x: u.offset.x + image.alignment.x * mmPerPx, y: u.offset.y + image.alignment.y * mmPerPx };
  };
  const [g, f] = [planPoint(ground.id, GROUND_IMAGE), planPoint(first.id, FIRST_IMAGE)];
  expect(Math.abs(g.x - f.x)).toBeLessThan(2);
  expect(Math.abs(g.y - f.y)).toBeLessThan(2);

  // Every Wall has its two faces.
  expect(plan.walls.length).toBeGreaterThan(0);
  expect(plan.walls.filter((w) => w.faceIds.length !== 2)).toEqual([]);
  for (const level of [ground, first]) {
    expect(
      plan.walls.some((w) => plan.wallFaces.find((f) => f.id === w.faceIds[0])!.levelId === level.id),
    ).toBe(true);
  }

  // Rooms by floor.
  for (const { name, floor } of floors) {
    const level = levelOf(plan, name);
    const expected = [...floor.rooms, ...floor.dividers.map((d) => d.room)];
    expect(
      roomsOf(plan)
        .filter((r) => r.levelId === level.id)
        .map((r) => [r.name, r.roomType])
        .sort(),
    ).toEqual(expected.map((r) => [r.name, r.roomType]).sort());
    const levelOpenings = plan.openings.filter(
      (o) => plan.wallFaces.find((f) => f.id === o.wallFaceId)!.levelId === level.id,
    );
    expect(counts(levelOpenings.map((o) => o.type))).toEqual(counts(floor.openings.map((o) => o.type)));
    const placed = plan.devices
      .filter((d) => plan.spaces.find((s) => s.id === d.spaceId)!.levelId === level.id)
      .map((d) => [d.type, d.mount, plan.spaces.find((s) => s.id === d.spaceId)!.name]);
    expect(placed).toEqual(floor.devices.map((d) => [d.type, d.mount, d.room]));
  }
  expect(plan.devices.filter((d) => d.type === "board")).toHaveLength(1);

  // The calibrated edges and the labels: Garage 5.6 x 5.5 m, Home office 2.7 x 2.6 m, Bed 1 4.0 x 4.3 m.
  const garage = sizeOf(plan, ground.id, "Garage");
  expect(Math.abs(garage.width - 5600)).toBeLessThan(60);
  expect(Math.abs(garage.height - 5500)).toBeLessThan(150);
  const bed1 = sizeOf(plan, first.id, "Bed 1");
  expect(Math.abs(bed1.width - 4000)).toBeLessThan(60);

  // The roof and the attic areas are on the top Level only.
  expect(ground.roof).toBeUndefined();
  expect(first.roof).toMatchObject(ROOF);
  expect(first.roof!.eaveWallFaceIds).toHaveLength(EAVES.length);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(ATTIC_AREAS.map((a) => a.kind));
  expect(plan.atticAreas.every((a) => a.levelId === first.id)).toBe(true);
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
  return { name: "fp-03.zip", mimeType: "application/zip", buffer: Buffer.from(zipSync(files)) };
}

// A wide window for the wide plan: fitted, one image pixel is about one screen pixel.
test.use({ viewport: { width: 2400, height: 1400 } });

test.describe.serial("fp-03: trace a two-storey house from an empty project", () => {
  test.describe.configure({ timeout: 300_000 });

  test("trace it, download the .zip and open it again", async ({ page }, testInfo) => {
    await openStartScreen(page);
    await page.getByRole("button", { name: "New project", exact: true }).click();
    await page.getByRole("menuitem", { name: "Empty" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);
    await only2d(page);

    // The ground floor: image, calibration, Alignment point, then the house.
    const ground = floorDriver(page, "ground");
    await setLevelField(page, "Ceiling height", `${LEVELS.ground.ceilingHeightMm / 1000}m`);
    testInfo.annotations.push({
      type: "check measurement, ground floor",
      description: await calibrate(page, "ground", GROUND_IMAGE),
    });
    await setAlignmentPoint(page, "ground", GROUND_IMAGE);
    await traceWalls(page, ground, GROUND);
    await makeRooms(page, ground, GROUND);
    await addOpenings(page, ground, GROUND);
    await placeDevices(page, ground, GROUND);
    await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();

    // The first floor: a Level above, the same image calibrated again, an Alignment point on the
    // stairs, and the Align button before anything is traced, so that its Walls land over the ground floor's.
    await addFirstFloor(page);
    const first = floorDriver(page, "first");
    testInfo.annotations.push({
      type: "check measurement, first floor",
      description: await calibrate(page, "first", FIRST_IMAGE),
    });
    await tool(page, "Select");
    const align = page.getByRole("button", { name: "Align to ground Level" });
    await expect(align).toBeDisabled();
    await setAlignmentPoint(page, "first", FIRST_IMAGE);
    await expect(align).toBeEnabled();
    const before = await planOf(page);
    await align.click();
    const aligned = await planOf(page);
    expect(
      aligned.underlays.find((u) => u.levelId === levelOf(aligned, LEVELS.first.name).id)!.offset,
    ).not.toEqual(before.underlays.find((u) => u.levelId === levelOf(before, LEVELS.first.name).id)!.offset);
    expect(aligned.wallFaces).toEqual(before.wallFaces);

    await traceWalls(page, first, FIRST);
    await makeRooms(page, first, FIRST);
    await addOpenings(page, first, FIRST);
    await placeDevices(page, first, FIRST);
    await attic(page, first);

    const built = await planOf(page);
    await page.screenshot({ path: testInfo.outputPath("fp03.png") });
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
    const file = testInfo.outputPath("fp-03.zip");
    await (await download).saveAs(file);
    if (EXPORT_DIR !== undefined) unzipInto(file, EXPORT_DIR);

    await test.step("open the downloaded .zip again", async () => {
      await page.getByRole("button", { name: /Untitled project/ }).click();
      await page.getByRole("menuitem", { name: "Close project" }).click();
      await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
      await openZip(page, file);
      await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
      await openInspector(page);
      const reopened = await planOf(page);
      expect(text(reopened)).toBe(text(withSnapshot));
      expect(summary(reopened)).toEqual(summary(built));
      await expect(page.locator("image[data-underlay]")).toBeVisible();
    });
  });

  test("the exported folder opens as a project", async ({ page }) => {
    test.skip(EXPORT_DIR === undefined, "set FP03_EXPORT_DIR to export the folder project");
    const zip = zipFolder(EXPORT_DIR!);
    const plan = JSON.parse(readFileSync(join(EXPORT_DIR!, "plan.json"), "utf8")) as Plan;
    await openStartScreen(page);
    await openZip(page, zip);
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);
    const opened = await planOf(page);
    expect(summary(opened)).toEqual(summary(plan));
    expect(summary(opened).warnings).toBe(0);
    await expect(page.locator("image[data-underlay]")).toBeVisible();
  });
});
