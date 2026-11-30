import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { derive, serializePlan, type Plan } from "@wirepath/engine";
import { folderFile, installFolderStub, openStartScreen, openZip, pickFolder, statusBar } from "./helpers.ts";

/*
 * The Milestone 2 acceptance test (PRD #46): from an empty project, trace docs/example-floorplan.png
 * through the real UI, make every room, add the doors and windows, place every device, set the
 * roof and its eaves, draw the attic areas; then save, close, reopen, take a Snapshot, edit and
 * restore it. Once on the zip path and once on the folder path. The test hook only reads the
 * Plan back; every change is made with the tools.
 *
 * Everything is placed from image pixels measured once on the 800 x 595 image (the table below).
 * The trace is not exact architecture: the Kitchen counter stub and the small window by the
 * entrance are left out, and the carport is drawn as a walled Garage.
 */

const IMAGE = fileURLToPath(new URL("../../../docs/example-floorplan.png", import.meta.url));

type Px = { x: number; y: number };
const P = (x: number, y: number): Px => ({ x, y });

/** The Calibration: Bedroom 1's inner width, 5.5 m on the image's label, 239 px across. */
const CALIBRATION = { a: P(541, 480), b: P(780, 480), length: "5.5m" };
/** The check measurement: Bedroom 3's inner depth, 4.4 m on its label, 192 px. */
const CHECK = { a: P(600, 165), b: P(600, 357), length: "4.4m" };
/** Image pixels per plan mm, to turn the Walls' thicknesses into pixels. */
const PX_PER_MM = 239 / 5500;

/** Where the faces lie on the image, in pixels: y of the horizontal ones, x of the vertical ones. */
const FACE = {
  // The inner faces of the outer Walls (the dark bands are 12 px, about 28 cm).
  top: 165,
  bottom: 545,
  left: 148,
  right: 781,
  // The Living room side of the Bedrooms 2 and 3 Walls, and the bedroom side of the lower one.
  bedroomsX: 533,
  bedroomsY: 362,
  bedroomsInside: 362 - 100 * PX_PER_MM,
  between23: 663,
  // The Living room side of the Bathroom and Bedroom 1 Walls, and the rooms' side of the long one.
  lowerX: 377,
  lowerY: 406,
  lowerInside: 406 + 120 * PX_PER_MM,
  // The Kitchen side of the Laundry's top Wall, and the Living room side of its right one.
  laundryY: 403,
  laundryInside: 403 + 90 * PX_PER_MM,
  laundryX: 291,
};
const OUTER_TOP = FACE.top - 280 * PX_PER_MM;
const OUTER_BOTTOM = FACE.bottom + 280 * PX_PER_MM;

/** A wall-pair chain: faces through `points`, each with its partner typed `thickness` away on side `sides[i]`. */
interface Chain {
  points: Px[];
  sides: Px[];
  thickness: string[];
}
const UP = P(0, -1);
const DOWN = P(0, 1);
const LEFT = P(-1, 0);
const RIGHT = P(1, 0);

const WALLS: Chain[] = [
  // The outer Walls: their inner faces clockwise from the top, partners 28 cm outside. Starting
  // mid-wall closes the loop on a straight stretch, so every corner is trimmed.
  {
    points: [
      P(510, FACE.top),
      P(FACE.right, FACE.top),
      P(FACE.right, FACE.bottom),
      P(FACE.left, FACE.bottom),
      P(FACE.left, FACE.top),
      P(510, FACE.top),
    ],
    sides: [UP, RIGHT, DOWN, LEFT, UP],
    thickness: ["28cm", "28cm", "28cm", "28cm", "28cm"],
  },
  // Bedrooms 2 and 3: their L-shaped Wall to the Living room, then the Wall between them.
  {
    points: [P(FACE.bedroomsX, FACE.top), P(FACE.bedroomsX, FACE.bedroomsY), P(FACE.right, FACE.bedroomsY)],
    sides: [RIGHT, UP],
    thickness: ["16cm", "10cm"],
  },
  {
    points: [P(FACE.between23, FACE.top), P(FACE.between23, FACE.bedroomsInside)],
    sides: [RIGHT],
    thickness: ["10cm"],
  },
  // The Bathroom and Bedroom 1: their L to the Living room, then the Wall between them.
  {
    points: [P(FACE.lowerX, FACE.bottom), P(FACE.lowerX, FACE.lowerY), P(FACE.right, FACE.lowerY)],
    sides: [RIGHT, DOWN],
    thickness: ["14cm", "12cm"],
  },
  { points: [P(533, FACE.lowerInside), P(533, FACE.bottom)], sides: [RIGHT], thickness: ["16cm"] },
  // The Laundry: an L from the left outer Wall to the bottom one.
  {
    points: [P(FACE.left, FACE.laundryY), P(FACE.laundryX, FACE.laundryY), P(FACE.laundryX, FACE.bottom)],
    sides: [DOWN, LEFT],
    thickness: ["9cm", "16cm"],
  },
];

/** The rooms, each from a click inside it. The Kitchen is split off the Living room with a divider. */
const ROOMS: { at: Px; type: string; name?: string }[] = [
  { at: P(420, 250), type: "living", name: "Living" },
  { at: P(220, 470), type: "utility", name: "Laundry" },
  { at: P(455, 480), type: "bathroom" },
  { at: P(660, 480), type: "bedroom", name: "Bedroom 1" },
  { at: P(720, 260), type: "bedroom", name: "Bedroom 2" },
  { at: P(600, 260), type: "bedroom", name: "Bedroom 3" },
];
const DIVIDER = [P(FACE.laundryX, FACE.top), P(FACE.laundryX, FACE.laundryY)];
/** The Garage, over the carport, kept over 70 cm from the house so its Walls do not pair with it. */
const GARAGE = { from: P(12, 300), to: P(95, 540) };

/** The Openings, from the gaps in the image's walls: the type, its middle, and a typed width for odd sizes. */
const OPENINGS: { type: string; at: Px; width?: string }[] = [
  { type: "Door 90", at: P(318, FACE.bottom) },
  { type: "Door 90", at: P(FACE.laundryX, 445) },
  { type: "Door 80", at: P(459, FACE.lowerY) },
  { type: "Door 90", at: P(605, FACE.lowerY) },
  { type: "Door 90", at: P(605, FACE.bedroomsY) },
  { type: "Door 90", at: P(743, FACE.bedroomsY) },
  { type: "Patio door", at: P(438, FACE.top), width: "2.2m" },
  { type: "Window 120", at: P(221, FACE.top), width: "2.2m" },
  { type: "Window 120", at: P(601, FACE.top) },
  { type: "Window 120", at: P(723, FACE.top) },
  { type: "Window 120", at: P(FACE.left, 198) },
  { type: "Window 120", at: P(FACE.left, 325) },
  { type: "Window 120", at: P(608, FACE.bottom) },
  { type: "Window 120", at: P(710, FACE.bottom) },
  { type: "Window 60", at: P(502, FACE.bottom) },
  { type: "Window 60", at: P(255, FACE.bottom) },
];

/** A click 3 px off a face (`into` the room), to hang a wall device on it: horizontal or vertical face. */
const nearH = (y: number, x: number, into: 1 | -1) => P(x, y + 3 * into);
const nearV = (x: number, y: number, into: 1 | -1) => P(x + 3 * into, y);

/** Every catalog device type at least once; the clicks per type, in order. */
const DEVICES: { type: string; at: Px[] }[] = [
  { type: "Main board", at: [nearV(FACE.left, 440, 1)] },
  { type: "Washing machine", at: [nearH(FACE.laundryInside, 230, 1)] },
  { type: "Cooktop", at: [nearV(FACE.left, 270, 1)] },
  { type: "Oven", at: [nearV(FACE.left, 245, 1)] },
  { type: "Dishwasher", at: [nearH(FACE.laundryY, 230, -1)] },
  // One per room: Kitchen, Living, Laundry, Bathroom, Bedrooms 1, 2, 3, Garage.
  {
    type: "Ceiling light",
    at: [
      P(220, 280),
      P(420, 250),
      P(200, 450),
      P(455, 470),
      P(660, 470),
      P(720, 250),
      P(600, 250),
      P(55, 420),
    ],
  },
  {
    type: "Socket",
    at: [
      nearV(FACE.bedroomsX, 250, -1),
      nearV(FACE.right, 480, -1),
      nearV(FACE.right, 260, -1),
      nearV(540, 260, 1),
      nearV(FACE.left, 380, 1),
      nearV(533, 480, -1),
      // Outside, on the terrace side: an exterior-wall socket.
      P(300, OUTER_TOP - 2.3),
    ],
  },
  {
    type: "Switch",
    at: [
      nearH(FACE.bottom, 350, -1),
      nearH(FACE.lowerInside, 640, 1),
      nearH(FACE.bedroomsInside, 570, -1),
      nearH(FACE.lowerInside, 485, 1),
    ],
  },
  // Inside the Living room, and outside by the entrance: an exterior-wall light.
  { type: "Wall light", at: [nearH(FACE.top, 500, 1), P(360, OUTER_BOTTOM + 2.3)] },
];

/** The Eave faces: the outer faces of the long Walls, top (two faces: the loop starts mid-wall) and bottom. */
const EAVES = [P(300, OUTER_TOP), P(650, OUTER_TOP), P(450, OUTER_BOTTOM)];

/** The attic areas: a Trunk polygon along the ridge, Avoid over the Bathroom, Keep-out in Bedroom 3. */
const TRUNK = [P(200, 330), P(760, 330), P(760, 380), P(200, 380)];
const AVOID = { tool: "Avoid area", from: P(390, 420), to: P(520, 530) };
const KEEP_OUT = { tool: "Keep-out area", from: P(560, 200), to: P(640, 250) };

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

/** One wall-pair chain: click the corners; after each face, the partner's side and its typed thickness. */
async function wallChain(page: Page, chain: Chain) {
  await click(page, chain.points[0]!);
  for (let i = 1; i < chain.points.length; i++) {
    const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
    await click(page, b);
    const side = chain.sides[i - 1]!;
    await move(page, P((a.x + b.x) / 2 + side.x * 5, (a.y + b.y) / 2 + side.y * 5));
    await page.keyboard.type(chain.thickness[i - 1]!);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Escape");
}

/* ---------- The house, through the UI ---------- */

async function calibrate(page: Page) {
  await page.getByLabel("Floor plan image").first().setInputFiles(IMAGE);
  await expect(page.getByLabel("A to B is")).toBeVisible();
  await drag(page, CALIBRATION.a, CALIBRATION.b);
  await page.getByLabel("A to B is").fill(CALIBRATION.length);
  await page.getByLabel("A to B is").press("Enter");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await drag(page, CHECK.a, CHECK.b);
  await page.getByLabel("Real length").fill(CHECK.length);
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
    await roomType(page).selectOption(room.type);
    if (room.name !== undefined) await rename(page, room.name);
  }

  // The divider splits the open-plan Living room; the split-off part becomes the Kitchen.
  await tool(page, "Room divider");
  for (const at of DIVIDER) await click(page, at);
  await expect(roomType(page)).toBeFocused();
  await roomType(page).selectOption("kitchen");
  await rename(page, "Kitchen");

  // The Garage with the Rectangle room tool: four single faces and the room...
  await tool(page, "Rectangle room");
  await drag(page, GARAGE.from, GARAGE.to);
  await expect(roomType(page)).toBeFocused();
  await roomType(page).selectOption("garage");

  // ...whose faces get partners 12 cm outside, drawn as single faces (Alt: no snapping, exact points).
  const plan = await planOf(page);
  const faces = plan.wallFaces.slice(-4);
  const xs = faces.flatMap((f) => [f.a.x, f.b.x]);
  const ys = faces.flatMap((f) => [f.a.y, f.b.y]);
  const [x0, x1, y0, y1] = [
    Math.min(...xs) - 120,
    Math.max(...xs) + 120,
    Math.min(...ys) - 120,
    Math.max(...ys) + 120,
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
  await tool(page, "Opening");
  for (const opening of OPENINGS) {
    await page.getByRole("button", { name: new RegExp(`^${opening.type}`) }).click();
    if (opening.width !== undefined) {
      await move(page, opening.at);
      await page.keyboard.type(opening.width);
    }
    await click(page, opening.at);
  }
}

async function placeDevices(page: Page) {
  await tool(page, "Device");
  for (const device of DEVICES) {
    await page.getByRole("button", { name: new RegExp(`^${device.type}`) }).click();
    for (const at of device.at) await click(page, at);
  }
  // One main board per project: its type is greyed out now.
  await expect(page.getByRole("button", { name: /^Main board/ })).toBeDisabled();
}

/** Select and Pan: select the Living room wall light and set its height in the inspector; pan, then fit. */
async function selectAndPan(page: Page) {
  await tool(page, "Select");
  await click(page, nearH(FACE.top, 500, 1));
  await expect(page.getByRole("heading", { name: "Wall light" })).toBeVisible();
  const height = page.getByRole("textbox", { name: "Height above floor" });
  await height.fill("2.2m");
  await height.press("Enter");
  await click(page, P(605, FACE.bedroomsY));
  await expect(page.getByRole("heading", { name: "Door 90" })).toBeVisible();

  await tool(page, "Pan");
  await drag(page, P(400, 300), P(450, 320));
  await page.getByRole("button", { name: "Fit the plan" }).click();
}

async function attic(page: Page) {
  await tool(page, "Select");
  await page.keyboard.press("PageUp");
  await expect(page.getByRole("button", { name: "Trunk area", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add roof" }).click();
  await page.getByRole("textbox", { name: "Pitch" }).fill("40");
  await page.getByRole("textbox", { name: "Pitch" }).press("Enter");
  await page.getByRole("textbox", { name: "Knee wall height" }).fill("60cm");
  await page.getByRole("textbox", { name: "Knee wall height" }).press("Enter");
  // Pick arms the Eave face tool.
  await page.getByRole("button", { name: "Pick" }).click();
  for (const at of EAVES) await click(page, at);
  await expect(page.getByText("3 marked")).toBeVisible();

  await tool(page, "Trunk area");
  for (const at of TRUNK) await click(page, at);
  await page.keyboard.press("Enter");
  for (const area of [AVOID, KEEP_OUT]) {
    await tool(page, area.tool);
    await drag(page, area.from, area.to);
  }
  // Select picks the Keep-out area in the attic.
  await tool(page, "Select");
  await click(page, P(600, 225));
  await expect(page.getByLabel("Kind")).toHaveValue("keep-out");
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

function expectHouse(plan: Plan) {
  // No Warnings at all: every face paired, every room enclosed, every device in a room or on an
  // outer face, nothing in an Opening, the roof has eaves, the attic areas are inside the building.
  expect(derive(plan).warnings).toEqual([]);

  expect(plan.underlays).toMatchObject([
    { calibration: { realLengthMm: 5500 }, checkMeasurement: { realLengthMm: 4400 } },
  ]);
  expect(plan.walls).toHaveLength(17);
  expect(plan.walls.every((w) => w.faceIds.length === 2)).toBe(true);

  const rooms = plan.spaces.filter((s) => s.kind === "room");
  expect(rooms.map((r) => [r.name, r.roomType]).sort()).toEqual(
    [
      ["Bathroom", "bathroom"],
      ["Bedroom 1", "bedroom"],
      ["Bedroom 2", "bedroom"],
      ["Bedroom 3", "bedroom"],
      ["Garage", "garage"],
      ["Kitchen", "kitchen"],
      ["Laundry", "utility"],
      ["Living", "living"],
    ].sort(),
  );
  // Bedroom 1 is about the calibrated edge (traced a pixel wider each side): 5.5 m by 3.1 m, as the image says.
  const bedroom1 = rooms.find((r) => r.name === "Bedroom 1")!;
  const size = bounds(bedroom1.kind === "room" ? bedroom1.polygon.outline : []);
  expect(Math.abs(size.width - 5500)).toBeLessThan(60);
  expect(Math.abs(size.height - 3100)).toBeLessThan(100);

  const count = (values: string[]) =>
    Object.fromEntries([...new Set(values)].sort().map((v) => [v, values.filter((x) => x === v).length]));
  expect(count(plan.openings.map((o) => o.type))).toEqual({
    "door-80": 1,
    "door-90": 5,
    "patio-door": 1,
    "window-120": 7,
    "window-60": 2,
  });

  // Every catalog device type, one main board, two exterior-wall devices in the Outdoor area.
  expect(new Set(plan.devices.map((d) => d.type))).toEqual(
    new Set(plan.catalog.deviceTypes.map((t) => t.id)),
  );
  expect(plan.devices).toHaveLength(26);
  expect(plan.devices.filter((d) => d.type === "board")).toHaveLength(1);
  const outdoor = plan.spaces.find((s) => s.kind === "outdoor")!;
  expect(plan.devices.filter((d) => d.mount === "exterior-wall").map((d) => [d.type, d.spaceId])).toEqual([
    ["socket", outdoor.id],
    ["light-wall", outdoor.id],
  ]);
  const roomOf = (type: string) =>
    plan.devices.filter((d) => d.type === type).map((d) => plan.spaces.find((s) => s.id === d.spaceId)!.name);
  expect(roomOf("board")).toEqual(["Laundry"]);
  expect(roomOf("washing-machine")).toEqual(["Laundry"]);
  expect([...roomOf("cooktop"), ...roomOf("oven"), ...roomOf("dishwasher")]).toEqual([
    "Kitchen",
    "Kitchen",
    "Kitchen",
  ]);
  expect(roomOf("light-ceiling").sort()).toEqual(rooms.map((r) => r.name).sort());
  expect(plan.devices.find((d) => d.type === "light-wall" && d.mount === "wall")).toMatchObject({
    heightMm: 2200,
  });

  const level = plan.levels[0]!;
  expect(level.roof).toMatchObject({ kind: "gable", pitchDegrees: 40, kneeWallMm: 600 });
  expect(level.roof!.eaveWallFaceIds).toHaveLength(3);
  expect(plan.atticAreas.map((a) => a.kind)).toEqual(["trunk", "avoid", "keep-out"]);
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

  // Edits: delete Bedroom 2's ceiling light, rename the room.
  await tool(page, "Select");
  await click(page, P(720, 250));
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
    await page.getByRole("button", { name: "Empty" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();

    await buildHouse(page);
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
    await expect(page.getByRole("heading", { name: "New project" })).toBeVisible();

    await openZip(page, file);
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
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
    await page.getByRole("button", { name: "New project in a folder…" }).click();
    await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();

    await buildHouse(page);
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
    expect(text(await planOf(page))).toBe(text(built));
    await expect(page.locator("image[data-underlay]")).toBeVisible();

    const restored = await snapshotRoundTrip(page);
    await expect(statusBar(page)).toContainText("Saved", { timeout: 10_000 });
    expect(await folderFile(page, "acceptance-house", "plan.json")).toBe(text(restored));
  });
});
