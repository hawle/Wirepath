import { expect, test, type Page } from "@playwright/test";
import { newSampleProject, routed } from "./helpers.ts";

/*
 * Picking routes (#186): with the Select tool, a click on a box in 2D or a Drill point in 3D lists
 * its cables in the Inspector; a row click isolates a cable. Another tool picks nothing.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Inspector" });
const rows = (page: Page) => inspector(page).getByRole("list", { name: "Cables here" }).getByRole("button");

/**
 * Clicks the Room junction boxes drawn on the 2D plan until one is picked (a box at a Wall corner
 * or by an Opening gives the click to those), and gives where it was.
 */
async function pickABoxOnPlan(page: Page) {
  const boxes = page.locator("[data-routes-layer] [data-box]");
  const heading = inspector(page).getByRole("heading", { name: "Room junction box" });
  for (let i = 0; i < (await boxes.count()); i++) {
    const box = (await boxes.nth(i).boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.click(at.x, at.y);
    if (await heading.isVisible()) return at;
  }
  throw new Error("no box on the plan could be picked");
}

/**
 * A Drill point on screen in 3D that several cables pass (a ceiling light sits right under the
 * Drill point of its own cable, and a device wins the click), once the camera has come to rest.
 */
async function drillOnScreen(page: Page) {
  await page.waitForTimeout(800);
  return page.evaluate(() => {
    const api = window.__wirepath!.view3d()!;
    for (const o of api.objects()) {
      if (o.kind !== "drill" || !o.visible || ((o as { cableIds?: string[] }).cableIds?.length ?? 0) < 2)
        continue;
      const at = api.screenPoint(o.name);
      if (at !== null) return { id: o.id, at };
    }
    return null;
  });
}

test("a box picked in 2D and a Drill point picked in 3D list their cables", async ({ page }) => {
  await newSampleProject(page, { with3d: true });
  await routed(page);

  const at = await pickABoxOnPlan(page);
  await expect(inspector(page).getByRole("heading", { name: "Room junction box" })).toBeVisible();
  await expect(inspector(page)).toContainText(/cables? here/);
  expect(await rows(page).count()).toBeGreaterThan(0);
  await rows(page).first().click();
  await expect(rows(page).first()).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: test.info().outputPath("route-pick-2d.png") });

  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
  const drill = await drillOnScreen(page);
  expect(drill).not.toBeNull();
  await page.mouse.click(drill!.at.x, drill!.at.y);
  await expect(inspector(page).getByRole("heading", { name: "Drill point" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("route-pick-3d.png") });

  // Esc ends the pick; with another tool a click on the box picks nothing.
  await page.keyboard.press("Escape");
  await expect(inspector(page).getByRole("heading", { name: "Drill point" })).toBeHidden();
  await page.keyboard.press("m");
  await page.mouse.click(at.x, at.y);
  await expect(inspector(page).getByRole("heading", { name: "Room junction box" })).toBeHidden();
});
