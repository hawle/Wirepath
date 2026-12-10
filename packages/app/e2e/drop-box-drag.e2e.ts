import { expect, test, type Page } from "@playwright/test";
import { newSampleProject, routed } from "./helpers.ts";

/*
 * Drag Drops, Drill points and Room junction boxes (#191) in 3D: pick a box, drag the ring around
 * it (its Drill point moves: ceiling Waypoints), then drag the box itself (locked, pin dot). Each
 * is one edit that re-routes, and one Undo puts the old routes back.
 */

const plan = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);

async function settledRoutes(page: Page) {
  await routed(page);
  const p = await plan(page);
  return JSON.stringify({ routes: p.routes, routeLegs: p.routeLegs });
}

/** Clicks the plan's boxes until one shows the ring of its Drill point; returns its id. */
async function pickBoxWithRing(page: Page): Promise<string> {
  const ids = await page
    .locator("[data-routes-layer=''] [data-box]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-box")!));
  for (const id of ids) {
    const box = (await page.locator(`[data-routes-layer=''] [data-box="${id}"]`).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if ((await page.locator(`[data-drop-ring="${id}"]`).count()) > 0) return id;
  }
  throw new Error("no box with a Drill point ring");
}

/** A plan point (mm, at a height) on the 3D canvas, in client pixels. */
async function onCanvas(page: Page, p: { x: number; y: number; z: number }) {
  return page.evaluate((q) => {
    const api = window.__wirepath!.view3d()!;
    type V3 = { set(x: number, y: number, z: number): V3; project(c: unknown): V3; x: number; y: number };
    const camera = api.three.camera as { position: { clone(): V3 } };
    const v = camera.position
      .clone()
      .set(q.x / 1000, q.z / 1000, q.y / 1000)
      .project(camera);
    const rect = (api.three.gl as { domElement: HTMLCanvasElement }).domElement.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }, p);
}

async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++)
    await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
}

test("move a Drop and a box in 3D; Undo restores the old routes", async ({ page }) => {
  await newSampleProject(page, { with3d: true });
  const before = await settledRoutes(page);
  const boxId = await pickBoxWithRing(page);
  await page.screenshot({ path: test.info().outputPath("box-2d-picked.png") });
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
  await page.waitForTimeout(800);
  const box = (await plan(page)).boxes.find((b) => b.id === boxId)!;
  const panel = page.getByTestId("panel-3d");
  const camera = await page.evaluate(() => window.__wirepath!.view3d()!.camera());

  // The ring around the box (25 cm out from its middle) moves its Drill point.
  const ring = await onCanvas(page, { ...box.position, x: box.position.x + 250 });
  const ringTo = await onCanvas(page, { ...box.position, x: box.position.x + 1800 });
  await dragTo(page, ring, ringTo);
  await expect(panel.locator("[data-pin-label]")).toContainText("release to move the Drill point");
  await panel.screenshot({ path: test.info().outputPath("drop-3d-dragging.png") });
  await page.mouse.up();
  await expect(page.locator("[data-pin-toast]")).toContainText("Moved the Drill point");
  const waypoints = (await plan(page)).waypoints;
  expect(waypoints.length).toBeGreaterThan(0);
  expect(waypoints.every((w) => w.end !== undefined)).toBe(true);
  expect(await page.evaluate(() => window.__wirepath!.view3d()!.camera())).toEqual(camera);
  expect(await settledRoutes(page)).not.toBe(before);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await settledRoutes(page)).toBe(before);
  expect((await plan(page)).waypoints).toEqual([]);

  // The box's middle moves the box: locked, with a pin dot and Unlock in the Inspector.
  const onPlan = (await page.locator(`[data-routes-layer=''] [data-box="${boxId}"]`).boundingBox())!;
  await page.mouse.click(onPlan.x + onPlan.width / 2, onPlan.y + onPlan.height / 2);
  await expect(page.locator(`[data-drop-ring="${boxId}"]`)).toHaveCount(1);
  const middle = await onCanvas(page, box.position);
  const boxTo = await onCanvas(page, { ...box.position, x: box.position.x + 1000 });
  await dragTo(page, middle, boxTo);
  await expect(panel.locator("[data-pin-label]")).toContainText("Release to move the box");
  await page.mouse.up();
  const moved = (await plan(page)).boxes.find((b) => b.id === boxId)!;
  expect(moved.moved).toBe(true);
  expect(moved.position).not.toEqual(box.position);
  await expect(page.locator(`[data-box-pin="${boxId}"]`)).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Inspector" }).getByText("Moved by you, so locked here"),
  ).toBeVisible();
  expect(await settledRoutes(page)).not.toBe(before);
  await panel.screenshot({ path: test.info().outputPath("box-3d-locked.png") });
  await page.keyboard.press("ControlOrMeta+z");
  expect(await settledRoutes(page)).toBe(before);
  expect((await plan(page)).boxes.find((b) => b.id === boxId)).toEqual(box);
});
