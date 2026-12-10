import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { serializePlan, type Plan } from "@wirepath/engine";
import {
  ATTIC_AREAS,
  CALIBRATION,
  CHECK_MEASUREMENT,
  DEVICES,
  EAVES,
  GARAGE,
  KITCHEN_DIVIDER,
  OPENINGS,
  P,
  ROOF,
  ROOMS,
  WALLS,
  onFace,
  type ExampleDevice,
  type Px,
  type WallChain,
} from "./exampleHouse.ts";
import {
  acceptSplit,
  buildingWarnings,
  folderFile,
  installFolderStub,
  openStartScreen,
  openZip,
  pickFolder,
  statusBar,
  openInspector,
  routed,
} from "./helpers.ts";

/*
 * The Milestone 2 acceptance test (PRD #46): from an empty project, trace docs/example-floorplan.png
 * through the real UI, make every room, add the doors and windows, place every device, set the
 * roof and its eaves, draw the attic areas; then save, close, reopen, take a Snapshot, edit and
 * restore it. Once on the zip path and once on the folder path. The test hook only reads the
 * Plan back; every change is made with the tools. Where everything goes is the table in
 * exampleHouse.ts, measured once on the image.
 */

const IMAGE = fileURLToPath(new URL("../../../docs/example-floorplan.png", import.meta.url));

/* ---------- Driving the canvas ---------- */

/** The screen point of an image pixel: through the Underlay's placement and the plan group's matrix. */
const screenOf = (page: Page, px: Px) =>
  page.evaluate((px) => {
    const svg = document.querySelector('svg[role="img"][aria-label$=" plan"]')!;
    const m = /matrix\(([^)]+)\)/
      .exec(svg.querySelector(":scope > g")!.getAttribute("transform")!)![1]!
      .split(/[ ,]+/)
      .map(Number);
    const box = svg.getBoundingClientRect();
    const u = window.__wirepath!.plan()!.underlays[0];
    // Before the Calibration the image is drawn 10 m wide from the origin.
    let mmPerPx = 10_000 / 800;
    let offset = { x: 0, y: 0 };
    if (u !== undefined) {
      const c = u.calibration;
      mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
      offset = u.offset;
    }
    const mm = { x: offset.x + px.x * mmPerPx, y: offset.y + px.y * mmPerPx };
    return { x: box.left + mm.x * m[0]! + m[4]!, y: box.top + mm.y * m[3]! + m[5]! };
  }, px);

/** The image pixel at a plan point, once the Underlay is calibrated. */
function pxOf(plan: Plan, mm: Px): Px {
  const u = plan.underlays[0]!;
  const c = u.calibration;
  const mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
  return { x: (mm.x - u.offset.x) / mmPerPx, y: (mm.y - u.offset.y) / mmPerPx };
}

const planOf = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);
/** A Plan as plan.json holds it: one canonical text, so two Plans compare whatever their array order. */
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

/** Arm a tool from the rail. */
const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

const roomType = (page: Page) => page.getByRole("combobox", { name: "Room type" });
async function rename(page: Page, name: string) {
  const field = page.getByRole("textbox", { name: "Name" });
  await field.fill(name);
  await field.press("Enter");
}

/** A catalog type's name, for its button in the inspector. */
const catalogName = (plan: Plan, kind: "deviceTypes" | "openingTypes", id: string) =>
  plan.catalog[kind].find((t) => t.id === id)!.name;
const startsWith = (name: string) => new RegExp(`^${name.replace(/[()]/g, "\\$&")}`);

/** Where a device is clicked: on its face's room side, 3 px off it; a ceiling device where it goes. */
const deviceClick = (d: ExampleDevice) =>
  d.mount === "ceiling" ? d.at : onFace(d.face, d.along, 3 * d.into);

/** One wall-pair chain: click the corners; after each face, the partner's side and its typed thickness. */
async function wallChain(page: Page, chain: WallChain) {
  await click(page, chain.points[0]!);
  for (let i = 1; i < chain.points.length; i++) {
    const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
    await click(page, b);
    const side = chain.sides[i - 1]!;
    await move(page, P((a.x + b.x) / 2 + side.x * 5, (a.y + b.y) / 2 + side.y * 5));
    await page.keyboard.type(`${chain.thicknessMm[i - 1]! / 10}cm`);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Escape");
}

/* ---------- The house, through the UI ---------- */

async function calibrate(page: Page) {
  await page.getByLabel("Floor plan image").first().setInputFiles(IMAGE);
  await expect(page.getByLabel("A to B is")).toBeVisible();
  await drag(page, CALIBRATION.pointA, CALIBRATION.pointB);
  await page.getByLabel("A to B is").fill(`${CALIBRATION.realLengthMm / 1000}m`);
  await page.getByLabel("A to B is").press("Enter");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await drag(page, CHECK_MEASUREMENT.pointA, CHECK_MEASUREMENT.pointB);
  await page.getByLabel("Real length").fill(`${CHECK_MEASUREMENT.realLengthMm / 1000}m`);
  await page.getByLabel("Real length").press("Enter");
  await expect(page.getByText(/% off, fine/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
}

async function traceWalls(page: Page) {
  await tool(page, "Wall face");
  await expect(page.getByRole("button", { name: "Wall pair" })).toHaveAttribute("aria-pressed", "true");
  for (const chain of WALLS) await wallChain(page, chain);
}

async function makeRooms(page: Page) {
  for (const room of ROOMS) {
    await tool(page, "Room");
    await click(page, room.at);
    await expect(roomType(page)).toBeFocused();
    await roomType(page).selectOption(room.roomType);
    // "Bathroom" is the name the type suggests; the others are typed.
    if (room.name !== "Bathroom") await rename(page, room.name);
  }

  // The divider splits the open-plan Living room; the split-off part becomes the Kitchen.
  await tool(page, "Room divider");
  for (const at of KITCHEN_DIVIDER.polyline) await click(page, at);
  await acceptSplit(page);
  await expect(roomType(page)).toBeFocused();
  await roomType(page).selectOption(KITCHEN_DIVIDER.room.roomType);
  await rename(page, KITCHEN_DIVIDER.room.name);

  // The Garage with the Rectangle room tool: four single faces and the room...
  await tool(page, "Rectangle room");
  await drag(page, GARAGE.from, GARAGE.to);
  await expect(roomType(page)).toBeFocused();
  await roomType(page).selectOption(GARAGE.room.roomType);

  // ...whose faces get partners outside, drawn as single faces (Alt: no snapping, exact points).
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
    await click(page, pxOf(plan, corner));
  await page.keyboard.up("Alt");
  await page.keyboard.press("Escape");
  await tool(page, "Wall face");
  await page.getByRole("button", { name: "Wall pair" }).click();
}

async function addOpenings(page: Page) {
  const plan = await planOf(page);
  await tool(page, "Opening");
  for (const opening of OPENINGS) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "openingTypes", opening.type)) })
      .click();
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
  // One main board per project: its type is greyed out now.
  await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();
}

/** Select and Pan: select a wall device with a height in the table and set it in the inspector; pan, then fit. */
async function selectAndPan(page: Page) {
  await tool(page, "Select");
  for (const device of DEVICES) {
    if (device.mount === "ceiling" || device.heightMm === undefined) continue;
    await click(page, deviceClick(device));
    const height = page.getByRole("textbox", { name: "Height above floor" });
    await height.fill(`${device.heightMm / 1000}m`);
    await height.press("Enter");
  }
  const door = OPENINGS.find((o) => o.type === "door-90")!;
  await click(page, onFace(door.face, door.along));
  await expect(page.getByRole("heading", { name: "Door 90" })).toBeVisible();

  await tool(page, "Pan");
  await drag(page, P(400, 300), P(450, 320));
  await page.getByRole("button", { name: "Fit the plan" }).click();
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
  // Pick arms the Eave face tool.
  await page.getByRole("button", { name: "Pick" }).click();
  for (const eave of EAVES) await click(page, onFace(eave.face, eave.along));
  await expect(page.getByText(`${EAVES.length} marked`)).toBeVisible();

  // The first area as a polygon of clicks (Enter closes it), the others as dragged rectangles.
  for (const [i, area] of ATTIC_AREAS.entries()) {
    await tool(page, AREA_TOOL[area.kind]);
    if (i === 0) {
      for (const at of area.polygon) await click(page, at);
      await page.keyboard.press("Enter");
    } else {
      await drag(page, area.polygon[0]!, area.polygon[2]!);
    }
  }
  // Select picks an area in the attic.
  const last = ATTIC_AREAS.at(-1)!;
  await tool(page, "Select");
  await click(
    page,
    P((last.polygon[0]!.x + last.polygon[2]!.x) / 2, (last.polygon[0]!.y + last.polygon[2]!.y) / 2),
  );
  await expect(page.getByLabel("Kind")).toHaveValue(last.kind);
  await page.keyboard.press("Escape");
  await page.keyboard.press("PageDown");
}

async function buildHouse(page: Page) {
  await calibrate(page);
  await traceWalls(page);
  await makeRooms(page);
  await addOpenings(page);
  await placeDevices(page);
  await selectAndPan(page);
  await attic(page);
}

/* ---------- What the house must be ---------- */

const bounds = (points: readonly Px[]) => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};

const counts = (values: readonly string[]) =>
  Object.fromEntries([...new Set(values)].sort().map((v) => [v, values.filter((x) => x === v).length]));

function expectHouse(plan: Plan) {
  // No Warnings at all: every face paired, every room enclosed, every device in a room or on an
  // outer face, nothing in an Opening, the roof has eaves, the attic areas are inside the building.
  expect(buildingWarnings(plan)).toEqual([]);

  expect(plan.underlays).toMatchObject([
    {
      calibration: CALIBRATION,
      checkMeasurement: CHECK_MEASUREMENT,
    },
  ]);
  // A Wall per face of the chains, and four for the Garage: every one with two faces.
  const chainFaces = WALLS.reduce((n, chain) => n + chain.points.length - 1, 0);
  expect(plan.walls).toHaveLength(chainFaces + 4);
  expect(plan.walls.every((w) => w.faceIds.length === 2)).toBe(true);

  const rooms = plan.spaces.filter((s) => s.kind === "room");
  const expected = [...ROOMS, KITCHEN_DIVIDER.room, GARAGE.room];
  expect(rooms.map((r) => [r.name, r.roomType]).sort()).toEqual(
    expected.map((r) => [r.name, r.roomType]).sort(),
  );
  // Bedroom 1 is about the calibrated edge (traced a pixel wider each side): 5.5 m by 3.1 m, as the image says.
  const bedroom1 = rooms.find((r) => r.name === "Bedroom 1")!;
  const size = bounds(bedroom1.kind === "room" ? bedroom1.polygon.outline : []);
  expect(Math.abs(size.width - 5500)).toBeLessThan(60);
  expect(Math.abs(size.height - 3100)).toBeLessThan(100);

  expect(counts(plan.openings.map((o) => o.type))).toEqual(counts(OPENINGS.map((o) => o.type)));
  for (const opening of OPENINGS.filter((o) => o.widthMm !== undefined)) {
    expect(plan.openings.find((o) => o.type === opening.type && o.widthMm === opening.widthMm)).toBeDefined();
  }

  // Every catalog device type but Milestone 5's AC unit and Boiler (the sample has neither), one
  // main board, each device in its room (exterior ones Outdoor).
  const notInSample = new Set(["ac-unit", "boiler"]);
  expect(new Set(plan.devices.map((d) => d.type))).toEqual(
    new Set(plan.catalog.deviceTypes.map((t) => t.id).filter((id) => !notInSample.has(id))),
  );
  expect(plan.devices.filter((d) => d.type === "board")).toHaveLength(1);
  const placed = plan.devices.map((d) => [
    d.type,
    d.mount,
    plan.spaces.find((s) => s.id === d.spaceId)!.name,
  ]);
  expect(placed).toEqual(DEVICES.map((d) => [d.type, d.mount, d.room]));
  for (const [i, d] of DEVICES.entries()) {
    if (d.mount !== "ceiling" && d.heightMm !== undefined)
      expect(plan.devices[i]).toMatchObject({ heightMm: d.heightMm });
  }

  const level = plan.levels[0]!;
  expect(level.roof).toMatchObject(ROOF);
  expect(level.roof!.eaveWallFaceIds).toHaveLength(EAVES.length);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(ATTIC_AREAS.map((a) => a.kind));
}

/** Take a Snapshot, change the house through the UI, restore the Snapshot: the house is back. */
async function snapshotRoundTrip(page: Page) {
  await page.getByRole("button", { name: "Snapshots" }).click();
  const popover = page.getByRole("dialog", { name: "Snapshots" });
  await expect(popover.getByRole("textbox", { name: "Snapshot name" })).toHaveValue("v1");
  await popover.getByRole("button", { name: "Save Snapshot" }).click();
  await expect(popover.getByRole("listitem")).toContainText("v1");
  const before = await planOf(page);
  await page.keyboard.press("Escape");

  // Edits: delete Bedroom 2's ceiling light, rename the room. The light is clicked where it is in
  // the Plan: placing it snapped it to a room guide, a few pixels from where the table put it.
  const bedroom2 = before.spaces.find((s) => s.name === "Bedroom 2")!;
  const [light] = before.devices.flatMap((d) =>
    d.mount === "ceiling" && d.spaceId === bedroom2.id ? [d] : [],
  );
  await tool(page, "Select");
  await click(page, pxOf(before, light!.position));
  await expect(page.getByRole("heading", { name: "Ceiling light" })).toBeVisible();
  await page.keyboard.press("Delete");
  await click(page, P(700, 300));
  await rename(page, "Guest room");
  const edited = await planOf(page);
  expect(edited.devices).toHaveLength(before.devices.length - 1);
  expect(edited.spaces.map((s) => s.name)).toContain("Guest room");

  await page.getByRole("button", { name: "Snapshots" }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await popover.getByRole("button", { name: "Restore v1" }).click();
  await expect(popover.getByRole("listitem").first()).toContainText("Before restoring v1");
  await page.keyboard.press("Escape");

  // The restored Plan is the Snapshot's; only the ID counters stay as high as they got.
  const restored = await planOf(page);
  expect(text({ ...restored, counters: {} })).toBe(text({ ...before, counters: {} }));
  expectHouse(restored);
  return restored;
}

test.use({ viewport: { width: 1600, height: 1000 } });

test.describe("Milestone 2 acceptance: trace the example floor plan from an empty project", () => {
  test.describe.configure({ timeout: 180_000 });

  test("on the zip path: download, close, open the .zip, then a Snapshot round trip", async ({
    page,
  }, testInfo) => {
    await openStartScreen(page);
    await page.getByRole("button", { name: "New project", exact: true }).click();
    await page.getByRole("menuitem", { name: "Empty" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);

    await buildHouse(page);
    await routed(page);
    const built = await planOf(page);
    expectHouse(built);
    await page.screenshot({ path: testInfo.outputPath("house.png") });

    await page.getByRole("button", { name: /Untitled project/ }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: /^Download \.zip/ }).click();
    const file = testInfo.outputPath("house.zip");
    await (await download).saveAs(file);
    await page.getByRole("button", { name: /Untitled project/ }).click();
    await page.getByRole("menuitem", { name: "Close project" }).click();
    await expect(page.getByRole("button", { name: "New project" })).toBeVisible();

    await openZip(page, file);
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);
    await routed(page);
    expect(text(await planOf(page))).toBe(text(built));
    // The image came back with it.
    await expect(page.locator("image[data-underlay]")).toBeVisible();

    await snapshotRoundTrip(page);
  });

  test("on the folder path: autosave, close, reopen the recent folder, then a Snapshot round trip", async ({
    page,
  }) => {
    await installFolderStub(page);
    await openStartScreen(page);
    await pickFolder(page, "acceptance-house");
    await page.getByRole("button", { name: "New project", exact: true }).click();
    await page.getByRole("menuitem", { name: "New project in a folder…" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);

    await buildHouse(page);
    await routed(page);
    const built = await planOf(page);
    expectHouse(built);
    await expect(statusBar(page)).toContainText("Saved", { timeout: 10_000 });
    expect(await folderFile(page, "acceptance-house", "plan.json")).toBe(text(built));

    await page
      .getByRole("button", { name: /Untitled project/ })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Close project" }).click();
    await page.getByRole("button", { name: "Reopen Untitled project" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
    await openInspector(page);
    expect(text(await planOf(page))).toBe(text(built));
    await expect(page.locator("image[data-underlay]")).toBeVisible();

    const restored = await snapshotRoundTrip(page);
    await expect(statusBar(page)).toContainText("Saved", { timeout: 10_000 });
    expect(await folderFile(page, "acceptance-house", "plan.json")).toBe(text(restored));
  });
});
