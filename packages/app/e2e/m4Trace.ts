import { expect, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";
import { derive, serializePlan, type Plan } from "@wirepath/engine";
import { openInspector, openStartScreen, only2d, openZip } from "./helpers.ts";

/*
 * The steps the Milestone 4 house traces share (PRD #172 "Testing Decisions" → End to end, #193).
 * Each house is traced from its image through the real UI, like the Milestone 3 specs do, with the
 * Milestone 4 device list and attic areas from its `*M4House.ts` table; the topology is the
 * tool's proposal. The finished plan is saved as an engine fixture for the router house tests.
 * Plain drivers: what goes where is in the tables.
 */

export interface Px {
  readonly x: number;
  readonly y: number;
}
export const P = (x: number, y: number): Px => ({ x, y });

/** A face of a house table: horizontal at y = line, or vertical at x = line. */
export interface FaceLine {
  readonly axis: "h" | "v";
  readonly line: number;
}
export const h = (line: number): FaceLine => ({ axis: "h", line });
export const v = (line: number): FaceLine => ({ axis: "v", line });
export const onFace = (face: FaceLine, along: number, off = 0): Px =>
  face.axis === "h" ? P(along, face.line + off) : P(face.line + off, along);

/**
 * A Milestone 4 device. A wall device hangs on `face` at `along`, on the room side `into` (+1:
 * toward larger x or y); an exterior-wall one on an outer face, outside (`room` "Outdoor"). A
 * ceiling device sits at `at`. `why` says which line of the device rule put it there.
 */
export type M4Device =
  | { type: string; mount: "ceiling"; at: Px; room: string; why: string }
  | {
      type: string;
      mount: "wall" | "exterior-wall";
      face: FaceLine;
      along: number;
      into: 1 | -1;
      room: string;
      why: string;
    };

export const wall = (
  type: string,
  face: FaceLine,
  along: number,
  into: 1 | -1,
  room: string,
  why: string,
): M4Device => ({ type, mount: "wall", face, along, into, room, why });
export const outside = (
  type: string,
  face: FaceLine,
  along: number,
  into: 1 | -1,
  why: string,
): M4Device => ({
  type,
  mount: "exterior-wall",
  face,
  along,
  into,
  room: "Outdoor",
  why,
});
export const ceilingLight = (room: string, at: Px): M4Device => ({
  type: "light-ceiling",
  mount: "ceiling",
  at,
  room,
  why: "ceiling light",
});

/** An attic area: the first of a house's areas is clicked as a polygon, the others dragged corner to corner. */
export interface M4Area {
  readonly kind: "trunk" | "avoid" | "keep-out";
  readonly polygon: readonly Px[];
  readonly over: string;
}

export interface RoomSpec {
  readonly name: string;
  readonly roomType: string;
}
/** A room from a point inside it, or a Room divider that splits a part off the room it crosses. */
export type RoomStep = { room: RoomSpec; at: Px } | { divider: readonly Px[]; room: RoomSpec };

export interface WallChain {
  readonly points: readonly Px[];
  readonly sides: readonly Px[];
  readonly thicknessMm: readonly number[];
}

export interface OpeningSpec {
  readonly type: string;
  readonly face: FaceLine;
  readonly along: number;
  readonly widthMm?: number;
  readonly hinge?: "left" | "right";
  readonly swing?: "face" | "partner";
}

export interface Measure {
  readonly pointA: Px;
  readonly pointB: Px;
  readonly realLengthMm: number;
}

/* ---------- Driving the canvas ---------- */

/**
 * Clicks in the image pixels of one Level's Underlay (`level`: its index by elevation), through
 * the Underlay's placement and the plan group's matrix. Before the Calibration the image is drawn
 * 10 m wide from the origin.
 */
export function driver(page: Page, imageWidth: number, level = 0) {
  const screenOf = (px: Px) =>
    page.evaluate(
      ({ px, width, level }) => {
        const svg = document.querySelector('svg[role="img"][aria-label$=" plan"]')!;
        const m = /matrix\(([^)]+)\)/
          .exec(svg.querySelector(":scope > g")!.getAttribute("transform")!)![1]!
          .split(/[ ,]+/)
          .map(Number);
        const box = svg.getBoundingClientRect();
        const plan = window.__wirepath!.plan()!;
        const sorted = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
        const id = sorted[level]?.id;
        const u =
          plan.underlays.find((u) => u.levelId === id) ?? (level === 0 ? plan.underlays[0] : undefined);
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
      { px, width: imageWidth, level },
    );
  async function move(px: Px) {
    const s = await screenOf(px);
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
export type Driver = ReturnType<typeof driver>;

export const planOf = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);
export const tool = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const catalogName = (plan: Plan, kind: "deviceTypes" | "openingTypes", id: string) =>
  plan.catalog[kind].find((t) => t.id === id)!.name;
const startsWith = (name: string) => new RegExp(`^${name.replace(/[()]/g, "\\$&")}`);

/** An empty project in the Workbench, 2D only. */
export async function newEmptyProject(page: Page) {
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await only2d(page);
}

/* ---------- The house, through the UI ---------- */

/** Load the image on the active Level and calibrate it; `typed` is how the two lengths are typed. */
export async function calibrate(
  page: Page,
  d: Driver,
  image: string,
  calibration: Measure,
  check: Measure,
  typed = { calibration: `${calibration.realLengthMm / 1000}m`, check: `${check.realLengthMm / 1000}m` },
) {
  await page.getByLabel("Floor plan image").first().setInputFiles(fileURLToPath(image));
  await expect(page.getByLabel("A to B is")).toBeVisible();
  await d.drag(calibration.pointA, calibration.pointB);
  await page.getByLabel("A to B is").fill(typed.calibration);
  await page.getByLabel("A to B is").press("Enter");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await d.drag(check.pointA, check.pointB);
  await page.getByLabel("Real length").fill(typed.check);
  await page.getByLabel("Real length").press("Enter");
  await expect(page.getByText(/% off, fine/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
}

/** Wall-pair chains: click the corners; after each face, the partner's side and its typed thickness. */
export async function traceWalls(page: Page, d: Driver, chains: readonly WallChain[], sideStep = 4) {
  await tool(page, "Wall face");
  await expect(page.getByRole("button", { name: "Wall pair" })).toHaveAttribute("aria-pressed", "true");
  for (const chain of chains) {
    await d.click(chain.points[0]!);
    for (let i = 1; i < chain.points.length; i++) {
      const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
      await d.click(b);
      const side = chain.sides[i - 1]!;
      await d.move(P((a.x + b.x) / 2 + side.x * sideStep, (a.y + b.y) / 2 + side.y * sideStep));
      await page.keyboard.type(`${chain.thicknessMm[i - 1]!}mm`);
      await page.keyboard.press("Enter");
    }
    await page.keyboard.press("Escape");
  }
}

const roomType = (page: Page) => page.getByRole("combobox", { name: "Room type" });
async function nameRoom(page: Page, room: RoomSpec) {
  await expect(roomType(page)).toBeFocused();
  await roomType(page).selectOption(room.roomType);
  const field = page.getByRole("textbox", { name: "Name" });
  await field.fill(room.name);
  await field.press("Enter");
}

/** The rooms in order: the Room tool on a point, or a Room divider (Enter keeps the larger part). */
export async function makeRooms(page: Page, d: Driver, steps: readonly RoomStep[]) {
  for (const step of steps) {
    if ("divider" in step) {
      await tool(page, "Room divider");
      for (const at of step.divider) await d.click(at);
      await expect(page.getByRole("alertdialog", { name: /^Which part is/ })).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("alertdialog")).toBeHidden();
    } else {
      await tool(page, "Room");
      await d.click(step.at);
    }
    await nameRoom(page, step.room);
  }
}

export async function addOpenings(page: Page, d: Driver, openings: readonly OpeningSpec[]) {
  const plan = await planOf(page);
  await tool(page, "Opening");
  for (const opening of openings) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "openingTypes", opening.type)) })
      .click();
    if (opening.hinge !== undefined)
      await page
        .getByRole("group", { name: "Hinge" })
        .getByRole("button", { name: opening.hinge === "left" ? "Left" : "Right" })
        .click();
    if (opening.swing !== undefined)
      await page
        .getByRole("group", { name: "Swing" })
        .getByRole("button", { name: opening.swing === "face" ? "This face" : "Far face" })
        .click();
    const at = onFace(opening.face, opening.along);
    if (opening.widthMm !== undefined) {
      await d.move(at);
      await page.keyboard.type(`${opening.widthMm}mm`);
    }
    await d.click(at);
  }
}

/** Where a device is clicked: 3 px off its face on its side; a ceiling device where it goes. */
const deviceClick = (device: M4Device) =>
  device.mount === "ceiling" ? device.at : onFace(device.face, device.along, 3 * device.into);

export async function placeDevices(page: Page, d: Driver, devices: readonly M4Device[]) {
  const plan = await planOf(page);
  await tool(page, "Device");
  for (const device of devices) {
    await page
      .getByRole("button", { name: startsWith(catalogName(plan, "deviceTypes", device.type)) })
      .click();
    await d.click(deviceClick(device));
  }
}

const AREA_TOOL = { trunk: "Trunk area", avoid: "Avoid area", "keep-out": "Keep-out area" } as const;

/** The roof of the active (top) Level, its eaves, and the attic areas. */
export async function attic(
  page: Page,
  d: Driver,
  roof: { kind: string; pitchDegrees: number; kneeWallMm: number },
  eaves: readonly { face: FaceLine; along: number }[],
  areas: readonly M4Area[],
) {
  await tool(page, "Select");
  await page.keyboard.press("PageUp");
  await expect(page.getByRole("button", { name: "Trunk area", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add roof" }).click();
  await page.getByRole("combobox", { name: "Roof" }).selectOption(roof.kind);
  await page.getByRole("textbox", { name: "Pitch" }).fill(String(roof.pitchDegrees));
  await page.getByRole("textbox", { name: "Pitch" }).press("Enter");
  await page.getByRole("textbox", { name: "Knee wall height" }).fill(`${roof.kneeWallMm}mm`);
  await page.getByRole("textbox", { name: "Knee wall height" }).press("Enter");
  await page.getByRole("button", { name: "Pick" }).click();
  for (const eave of eaves) await d.click(onFace(eave.face, eave.along));
  await expect(page.getByText(`${eaves.length} marked`)).toBeVisible();
  for (const [i, area] of areas.entries()) {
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

/**
 * Tick switch links in a lights Circuit's edit dialog (Circuits tab → Edit → Switch links), each
 * by its checkbox name ("Staircase switch turns on Stairwell ceiling light"), and save them.
 */
export async function linkSwitches(page: Page, circuit: RegExp, ticks: readonly string[]) {
  await page.getByRole("tab", { name: "Circuits" }).click();
  await page.getByRole("button", { name: circuit }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Switch links" }).click();
  for (const name of ticks) await dialog.getByRole("checkbox", { name }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("tab", { name: "Plan" }).click();
}

/**
 * The outdoor light's switch, the way a user adds it (PRD #172 story 18): Circuits tab, the
 * outdoor lights card's "no switch" note, Add switch. It goes inside, beside the entrance door
 * nearest the light. Returns the status line ("Switch added in Entry, inside the entrance door").
 */
export async function addOutdoorSwitch(page: Page): Promise<string> {
  await page.getByRole("tab", { name: "Circuits" }).click();
  const card = page.getByRole("article", { name: /Outdoor/ });
  await card.getByRole("note").getByRole("button", { name: "Add switch" }).click();
  const status = page.getByRole("status").filter({ hasText: /^Switch added in / });
  await expect(status).toBeVisible();
  const said = (await status.textContent()) ?? "";
  await page.getByRole("tab", { name: "Plan" }).click();
  return said;
}

/* ---------- What the house must be ---------- */

const spaceOf = (plan: Plan, id: string) => plan.spaces.find((s) => s.id === id)!;

/** The placed devices as [type, mount, room], in placing order: what the table says. */
export const placed = (plan: Plan, levelId?: string) =>
  plan.devices
    .filter((d) => levelId === undefined || spaceOf(plan, d.spaceId).levelId === levelId)
    .map((d) => [d.type, d.mount, spaceOf(plan, d.spaceId).name]);
export const expected = (devices: readonly M4Device[]) => devices.map((d) => [d.type, d.mount, d.room]);

/** Every Warning the plan has, as `rule: message (room type, …)` for the devices it names. */
export const warningsOf = (plan: Plan) =>
  derive(plan)
    .warnings.map((w) => {
      const devices = w.objectIds.flatMap((id) => {
        const d = plan.devices.find((x) => x.id === id);
        return d === undefined ? [] : [`${spaceOf(plan, d.spaceId).name} ${d.type}`];
      });
      return `${w.ruleId}: ${w.message}${devices.length > 0 ? ` (${devices.join(", ")})` : ""}`;
    })
    .sort();

/** Counts for the test's annotations. */
export const summary = (plan: Plan) => ({
  levels: plan.levels.length,
  walls: plan.walls.length,
  rooms: plan.spaces.filter((s) => s.kind === "room").length,
  openings: plan.openings.length,
  devices: plan.devices.length,
  atticAreas: plan.atticAreas.length,
  circuits: plan.circuits.length,
  switchedOutputs: plan.switchedOutputs.length,
  boxes: plan.boxes.length,
  cables: plan.cables.length,
});

/**
 * Save the finished plan as an engine fixture, `packages/engine/test/fixtures/<milestone>/<house>-plan.json`.
 * Milestone 4's are for the router house tests: devices, areas and the proposed topology, no routes.
 * Milestone 5's (#258) are the finished plan as the user would save it, routes included, for the
 * wiring, BOM and circuit tests.
 */
export function saveFixture(house: string, plan: Plan, milestone: "m4" | "m5" = "m4") {
  // The Milestone 4 fixture holds devices, areas and topology only: routes the Worker may
  // already have folded in are stripped, not asserted away.
  if (milestone === "m4") plan = { ...plan, routes: [], routeLegs: [] };
  const dir = new URL(`../../engine/test/fixtures/${milestone}/`, import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${house}-plan.json`, dir), serializePlan(plan));
}

/* ---------- Saved traces: what the house specs open instead of tracing (#286) ---------- */

/**
 * A house's trace as plain files, `e2e/fixtures/traces/<house>-<milestone>.plan.json`: the plan as
 * the trace leaves it, before the acceptance run's hand edits: devices, areas, the proposed topology
 * and the routes the app had folded in by then (the acceptance run starts from the routes the trace
 * had, as it always did; a plan opened without routes can route to a different total). The house
 * specs open it; the `@trace` runs write it. Not the engine fixtures (`saveFixture`), which are the
 * plans after the hand edits.
 */
export type TracedHouse = "sample" | "fp01" | "fp02" | "fp03";
const traceFile = (house: TracedHouse, milestone: "m4" | "m5") =>
  new URL(`./fixtures/traces/${house}-${milestone}.plan.json`, import.meta.url);

/** Write the trace a `@trace` run has just made, ready for `openTrace`. */
export function saveTrace(house: TracedHouse, milestone: "m4" | "m5", plan: Plan) {
  const file = traceFile(house, milestone);
  mkdirSync(new URL("./", file), { recursive: true });
  writeFileSync(file, serializePlan(plan));
}

/**
 * Open a house's saved trace as a user opens a .zip, with the floor plan images the plan names from
 * docs/, in the state `newEmptyProject` leaves a trace in (Inspector open, 2D only). Returns the
 * Plan as the app read it, for the spec's checks.
 */
export async function openTrace(
  page: Page,
  house: TracedHouse,
  milestone: "m4" | "m5",
  /** The Level the trace ended on and the acceptance run works on, for a house with several. */
  level?: string,
): Promise<Plan> {
  const text = readFileSync(traceFile(house, milestone), "utf8");
  const images = [...new Set((JSON.parse(text) as Plan).underlays.map((u) => u.file))];
  const zip = zipSync({
    "plan.json": Buffer.from(text),
    ...Object.fromEntries(
      images.map((name) => [name, readFileSync(new URL(`../../../docs/${name}`, import.meta.url))]),
    ),
  });
  await openStartScreen(page);
  await openZip(page, {
    name: `${house}-${milestone}.zip`,
    mimeType: "application/zip",
    buffer: Buffer.from(zip),
  });
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await only2d(page);
  const plan = await planOf(page);
  if (level !== undefined) {
    const names = plan.levels.map((l) => l.name.replace(/[()]/g, "\\$&")).join("|");
    await page.getByRole("button", { name: new RegExp(`^(${names}) Level`) }).click();
    await page
      .getByRole("menuitem", { name: new RegExp(`^${level}\\b`) })
      .first()
      .click();
    await expect(page.getByRole("button", { name: `${level} Level` })).toBeVisible();
    return planOf(page);
  }
  return plan;
}
