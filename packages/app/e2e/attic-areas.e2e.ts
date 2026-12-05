import { expect, test } from "@playwright/test";
import { newSampleProject, only2d, routed } from "./helpers.ts";

test("Attic areas: draw a Keep-out rectangle, edit it with Select, undo each step", async ({ page }) => {
  await newSampleProject(page);
  await only2d(page);
  await page.keyboard.press("PageUp");
  // The sample has attic areas already, drawn over the headroom shading.
  await expect(page.locator("[data-attic-area]").first()).toBeVisible();
  const count = () => page.evaluate(() => window.__wirepath!.plan()!.atticAreas.length);
  const before = await count();

  // K arms Keep-out; press and drag draws a rectangle.
  await page.keyboard.press("k");
  await expect(page.getByRole("heading", { name: "Keep-out area" })).toBeVisible();
  const canvas = await page.getByRole("img", { name: /plan/ }).boundingBox();
  const cx = canvas!.x + canvas!.width / 2;
  const cy = canvas!.y + canvas!.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 40, cy + 30, { steps: 4 });
  await page.mouse.move(cx + 90, cy + 70, { steps: 4 });
  await page.mouse.up();
  expect(await count()).toBe(before + 1);
  await page.screenshot({ path: "/tmp/m2-tickets/attic-areas-70.png" });

  // Select it and drag it; one undo step puts it back. Routes pick before areas in Attic mode, so
  // wait for the re-route: until then the old runs still cross the new Keep-out area.
  await routed(page);
  await page.keyboard.press("v");
  await page.mouse.click(cx + 45, cy + 35);
  await expect(page.getByLabel("Kind")).toHaveValue("keep-out");
  const first = () =>
    page.evaluate(() => JSON.stringify(window.__wirepath!.plan()!.atticAreas.at(-1)!.polygon));
  const drawn = await first();
  await page.mouse.move(cx + 45, cy + 35);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 60, { steps: 5 });
  await page.mouse.up();
  expect(await first()).not.toBe(drawn);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await first()).toBe(drawn);

  // Delete removes the area; undo brings it back.
  await page.keyboard.press("Delete");
  expect(await count()).toBe(before);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await count()).toBe(before + 1);
});
