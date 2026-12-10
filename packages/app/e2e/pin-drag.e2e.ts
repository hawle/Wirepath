import { expect, test, type Page } from "@playwright/test";
import { newSampleProject, routed } from "./helpers.ts";

/*
 * Drag and pin (#190): pick a run, drag its ⊕ handle in 2D and in 3D; each cable gets a Waypoint,
 * the cables re-route, and one Undo puts the old routes back.
 */

const plan = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);

/** The middle of the longest attic run on the plan, on screen. */
async function longAtticRunOnScreen(page: Page) {
  return page.evaluate(() => {
    const p = window.__wirepath!.plan()!;
    let best = { length: 0, x: 0, y: 0 };
    for (const s of p.routeLegs) {
      if (s.kind !== "attic") continue;
      for (let i = 1; i < s.path.length; i++) {
        const a = s.path[i - 1]!;
        const b = s.path[i]!;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length > best.length) best = { length, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    }
    const layer = document.querySelector("[data-routes-layer='']") as SVGGraphicsElement;
    const at = new DOMPoint(best.x, best.y).matrixTransform(layer.getScreenCTM()!);
    return { x: at.x, y: at.y };
  });
}

async function pickLongRun(page: Page) {
  const at = await longAtticRunOnScreen(page);
  await page.mouse.click(at.x, at.y);
  await expect(
    page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Attic run" }),
  ).toBeVisible();
}

/** The routes of the Plan, once routing has settled. */
async function settledRoutes(page: Page) {
  await routed(page);
  const p = await plan(page);
  return JSON.stringify({ routes: p.routes, routeLegs: p.routeLegs });
}

async function dragBy(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (by.x * i) / 6, from.y + (by.y * i) / 6);
}

test("drag a run's handle in 2D and in 3D; Undo restores the old routes", async ({ page }) => {
  await newSampleProject(page, { with3d: true });
  const before = await settledRoutes(page);

  // 2D: pick a run, drag its handle.
  await pickLongRun(page);
  const handle = (await page.locator("[data-pin-layer] [data-run-handle]").first().boundingBox())!;
  const centre = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await dragBy(page, centre, { x: 50, y: 50 });
  const svg = page.getByRole("img", { name: "Ground floor plan" });
  await expect(svg.locator("[data-pin-label]")).toContainText("release to lock");
  await page.screenshot({ path: test.info().outputPath("pin-drag-2d-dragging.png") });
  await page.mouse.up();
  await expect(page.locator("[data-pin-toast]")).toContainText(/Locked \d+ cables?/);
  expect((await plan(page)).waypoints.length).toBeGreaterThan(0);
  const locked = await settledRoutes(page);
  expect(locked).not.toBe(before);
  await page.screenshot({ path: test.info().outputPath("pin-drag-2d-locked.png") });
  await page.keyboard.press("ControlOrMeta+z");
  expect(await settledRoutes(page)).toBe(before);
  expect((await plan(page)).waypoints).toEqual([]);

  // 3D: the picked run's handle shows there too; dragging it leaves the camera where it was.
  await pickLongRun(page);
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
  await page.waitForTimeout(800);
  const at = await page.evaluate(() => {
    const api = window.__wirepath!.view3d()!;
    let name: string | null = null;
    const scene = api.three.scene as { traverse(f: (o: { name: string }) => void): void };
    scene.traverse((o) => {
      if (name === null && o.name.startsWith("run-handle:")) name = o.name;
    });
    return name === null ? null : api.screenPoint(name);
  });
  expect(at).not.toBeNull();
  const camera = await page.evaluate(() => window.__wirepath!.view3d()!.camera());
  await dragBy(page, at!, { x: 40, y: 30 });
  await expect(page.getByTestId("panel-3d").locator("[data-pin-label]")).toContainText("release to lock");
  await page.getByTestId("panel-3d").screenshot({ path: test.info().outputPath("pin-drag-3d-dragging.png") });
  await page.mouse.up();
  expect((await plan(page)).waypoints.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__wirepath!.view3d()!.camera())).toEqual(camera);
  expect(await settledRoutes(page)).not.toBe(before);
  await page.getByTestId("panel-3d").screenshot({ path: test.info().outputPath("pin-drag-3d-locked.png") });
  await page.keyboard.press("ControlOrMeta+z");
  expect(await settledRoutes(page)).toBe(before);
});
