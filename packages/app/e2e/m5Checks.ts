import { expect, type Locator, type Page } from "@playwright/test";
import { derive, type Plan } from "@wirepath/engine";
import { openInspector, routed } from "./helpers.ts";
import { allWarnings, now, routingState, screenOf } from "./m4Acceptance.ts";
import { planOf, tool } from "./m4Trace.ts";

/*
 * The Milestone 5 acceptance checks (#277, PRD #256 "Acceptance test"), run on each house after
 * Milestone 4's acceptance run (m4Acceptance.ts): the IP Warnings fixed first with Set IP44, then
 * the house's trigger edits (one per rule check), the exact Warning list, each trigger Warning's
 * first fix clicked with the field it sets shown Locked, and the shorter final list. The steps a
 * user takes are UI steps; the few the UI cannot take yet go through the test hook, and say so.
 */

/** Every Warning on screen once routing has settled: the plan's and the routing result's, sorted. */
export async function shownWarnings(page: Page): Promise<string[]> {
  await routed(page);
  return allWarnings(await planOf(page), await routingState(page));
}

/** The Warnings list, the drawer the top bar's Warnings (n) button opens. */
export const warningsDrawer = (page: Page) => page.getByRole("dialog", { name: "Warnings" });

export async function openWarnings(page: Page): Promise<Locator> {
  const drawer = warningsDrawer(page);
  if (!(await drawer.isVisible())) await page.getByRole("button", { name: /^Warnings \(\d+\)$/ }).click();
  await expect(drawer).toBeVisible();
  return drawer;
}

export async function closeWarnings(page: Page) {
  const drawer = warningsDrawer(page);
  if (await drawer.isVisible()) await page.getByRole("button", { name: "Close the Warnings list" }).click();
  await expect(drawer).toBeHidden();
}

/** The project's settings dialog, from the project menu, on one section. */
export async function projectSettings(page: Page, section: "Supply" | "Rules"): Promise<Locator> {
  const plan = await planOf(page);
  await page.getByRole("button", { name: new RegExp(`^${plan.name}`) }).click();
  await page.getByRole("menuitem", { name: "Project settings…" }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  await dialog.getByRole("tab", { name: section }).click();
  await expect(dialog.getByRole("tab", { name: section })).toHaveAttribute("aria-selected", "true");
  return dialog;
}

export async function closeProjectSettings(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await routed(page);
}

/** A rule number or a main fuse typed into its field in Project settings, committed with Enter. */
export async function typeInto(field: Locator, value: string) {
  await field.fill(value);
  await field.press("Enter");
}

/* ---------- IP fixes first ---------- */

/** The room types whose devices need IP44 (the IP rule's list, as the engine has it). */
const IP44_ROOM_TYPES = new Set(["outdoor", "bathroom", "utility", "laundry", "garage", "workshop", "shed"]);

/**
 * Every IP Warning of the list, fixed one by one with its Set IP44: `count` rows, each with the
 * dashed Unverified tag unless the IP rule is confirmed for the project. Afterwards every device in
 * a room type that needs IP44 carries an IP44 override.
 */
export async function fixIpWarnings(
  page: Page,
  { count, unverified }: { count: number; unverified: boolean },
) {
  const drawer = await openWarnings(page);
  const group = drawer.getByRole("region", { name: "IP rating too low" });
  const rows = group.getByRole("listitem");
  await expect(rows).toHaveCount(count);
  await expect(group.locator("[data-unverified]")).toHaveCount(unverified ? count : 0);
  for (let left = count; left > 0; left--) {
    const fix = rows.first().getByRole("button", { name: "Set IP44", exact: true });
    await expect(firstFix(rows.first())).toHaveText("Set IP44");
    await fix.click();
    await expect(rows).toHaveCount(left - 1);
  }
  await expect(group).toHaveCount(0);
  await routed(page);
  const plan = await planOf(page);
  const wet = plan.devices.filter((d) =>
    IP44_ROOM_TYPES.has(plan.spaces.find((s) => s.id === d.spaceId)?.roomType ?? ""),
  );
  expect(wet.length).toBeGreaterThanOrEqual(count);
  for (const d of wet) {
    const type = plan.catalog.deviceTypes.find((t) => t.id === d.type)!;
    expect(d.ipRating ?? type.ipRating, `${d.id} ${d.type}`).toBeGreaterThanOrEqual(44);
  }
}

/* ---------- Fixes ---------- */

/** The first fix of a Warning's row: the button after the row's own text button. */
const firstFix = (row: Locator) => row.getByRole("button").nth(1);

/** The one row of the Warnings list whose text matches. */
export async function warningRow(page: Page, text: string | RegExp): Promise<Locator> {
  const drawer = await openWarnings(page);
  const row = drawer.getByRole("listitem").filter({ hasText: text });
  await expect(row).toHaveCount(1);
  return row;
}

/** A Warning's row offers no fix. */
export async function expectNoFix(page: Page, text: string | RegExp) {
  const row = await warningRow(page, text);
  await expect(row.getByRole("button")).toHaveCount(1);
}

/**
 * Click the first fix of the Warning whose text matches (it must be `label`), and wait for the
 * routing it starts. Returns the longest main-thread task from the click until routing settled.
 */
export async function clickFirstFix(
  page: Page,
  text: string | RegExp,
  label: string | RegExp,
): Promise<number> {
  const row = await warningRow(page, text);
  const fix = firstFix(row);
  await expect(fix).toHaveText(label);
  await routed(page);
  const since = await now(page);
  await fix.click();
  await expect(warningsDrawer(page).getByRole("listitem").filter({ hasText: text })).toHaveCount(0);
  await routed(page);
  // Every long task since the click, the edit frame included (routedAfter leaves that frame out,
  // but the fix's own frame is where an open BOM tab recomputes).
  await page.waitForTimeout(300);
  return page.evaluate(
    (since) => Math.max(0, ...window.__longTasks!.filter((t) => t.start >= since - 1).map((t) => t.ms)),
    since,
  );
}

/* ---------- The Circuits page ---------- */

export async function circuitsTab(page: Page) {
  await page.getByRole("tab", { name: "Circuits" }).click();
}

export async function planTab(page: Page) {
  await page.getByRole("tab", { name: "Plan" }).click();
}

const roomOf = (plan: Plan, deviceId: string) => {
  const device = plan.devices.find((d) => d.id === deviceId)!;
  return plan.spaces.find((s) => s.id === device.spaceId)!.name;
};

/** The device of a type in a room (the first, or the nth). */
export function deviceIn(plan: Plan, room: string, type: string, n = 0) {
  const found = plan.devices.filter((d) => d.type === type && roomOf(plan, d.id) === room);
  if (found[n] === undefined) throw new Error(`no ${type} ${n + 1} in ${room}`);
  return found[n];
}

/** The Circuit a device is on. */
export function circuitOf(plan: Plan, deviceId: string) {
  const circuit = plan.circuits.find((c) => c.deviceIds.includes(deviceId));
  if (circuit === undefined) throw new Error(`${deviceId} is on no Circuit`);
  return circuit;
}

/** The Circuit's protection in the Circuits page's Inspector. */
export async function showCircuit(page: Page, circuitId: string): Promise<Locator> {
  await closeWarnings(page);
  await circuitsTab(page);
  const label = (await planOf(page)).circuits.find((c) => c.id === circuitId)!.label;
  const pick = page.getByRole("button", { name: new RegExp(`^Show ${label}\\b.* in the Inspector$`) });
  await expect(pick).toHaveCount(1);
  if ((await pick.getAttribute("aria-pressed")) !== "true") await pick.click();
  await expect(pick).toHaveAttribute("aria-pressed", "true");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  return inspector.getByRole("region", { name: "Protection" });
}

export type ProtectionField = "Meter" | "30 mA" | "Breaker" | "Cross-section" | "Phase";

/** The field shows Locked in the Circuit's Inspector: its padlock offers Unlock; and the plan agrees. */
export async function expectLocked(page: Page, circuitId: string, field: ProtectionField) {
  const protection = await showCircuit(page, circuitId);
  await expect(protection.getByRole("button", { name: `Unlock the ${field}`, exact: true })).toBeVisible();
  const key = {
    Meter: "meter",
    "30 mA": "rcd",
    Breaker: "breaker",
    "Cross-section": "crossSection",
    Phase: "phase",
  }[field];
  const circuit = (await planOf(page)).circuits.find((c) => c.id === circuitId)!;
  expect(circuit.lockedFields).toContain(key);
}

/** Pick a value from a protection chip on a Circuit card ("L1 breaker: B10" → "B16"). */
export async function pickChip(page: Page, chip: RegExp, value: string) {
  await closeWarnings(page);
  await circuitsTab(page);
  await page.getByRole("button", { name: chip }).click();
  await page.getByRole("menuitemradio", { name: value, exact: true }).click();
  await routed(page);
}

/* ---------- Devices ---------- */

/**
 * Tick or untick flags of one device in the Plan's Inspector (Dedicated circuit, Direct cable…):
 * the device is selected as a click on it would (through the test hook: it may be small on the plan).
 */
export async function setDeviceFlags(page: Page, deviceId: string, flags: readonly string[], on: boolean) {
  await closeWarnings(page);
  await planTab(page);
  await openInspector(page);
  await page.evaluate((id) => window.__wirepath!.select([{ kind: "device", id }]), deviceId);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  for (const flag of flags) {
    const box = inspector.getByRole("checkbox", { name: flag, exact: true });
    await box.setChecked(on);
    await routed(page);
  }
  await page.keyboard.press("Escape");
}

/* ---------- Placing a device ---------- */

/**
 * The Device tool: place a device of the catalog type `typeName` on a Wall face of the active
 * Level, `alongMm` along the face from its start and just inside `room`, as a click on the plan.
 */
export async function placeWallDevice(
  page: Page,
  typeName: string,
  face: { a: { x: number; y: number }; b: { x: number; y: number } },
  alongMm: number,
  room: { polygon: { outline: readonly { x: number; y: number }[] } },
) {
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
  const u = { x: (face.b.x - face.a.x) / length, y: (face.b.y - face.a.y) / length };
  const on = { x: face.a.x + u.x * alongMm, y: face.a.y + u.y * alongMm };
  // 40 mm off the face, on the room's side.
  const at = [40, -40]
    .map((into) => ({ x: on.x - u.y * into, y: on.y + u.x * into }))
    .find((p) => inside(room.polygon.outline, p))!;
  await planTab(page);
  await tool(page, "Device");
  await page.getByRole("button", { name: new RegExp(`^${typeName}\\b`) }).click();
  const s = await screenOf(page, at);
  await page.mouse.move(s.x, s.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await tool(page, "Select");
  await routed(page);
}

function inside(polygon: readonly { x: number; y: number }[], p: { x: number; y: number }) {
  let isIn = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) isIn = !isIn;
  }
  return isIn;
}

/** The plan's Warnings from the engine, as the house lists write them (`rule: message`). */
export const engineWarnings = (plan: Plan) => derive(plan).warnings.map((w) => `${w.ruleId}: ${w.message}`);
