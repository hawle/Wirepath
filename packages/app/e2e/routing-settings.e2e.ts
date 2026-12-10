import { expect, test } from "@playwright/test";
import { newSampleProject, routed } from "./helpers.ts";

/* Routing settings (#192), in Project settings (#261): edit a weight, every cable re-routes, Undo restores. */

test("a weight change re-routes everything and Undo brings the routes back", async ({ page }) => {
  await newSampleProject(page);
  await routed(page);
  const plan = () => page.evaluate(() => window.__wirepath!.plan());
  const before = await plan();

  await page.getByRole("button", { name: /Sample house/ }).click();
  await page.getByRole("menuitem", { name: "Project settings…" }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  // It opens on its first section, Rules (#268); Routing is the last.
  await expect(dialog.getByRole("tab", { name: "Supply" })).toHaveAttribute("aria-selected", "true");
  await dialog.getByRole("tab", { name: "Routing" }).click();
  await expect(dialog.getByRole("tab", { name: "Routing" })).toHaveAttribute("aria-selected", "true");
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/routing-settings.png" });

  const drill = dialog.getByRole("textbox", { name: "Rooms, Drill point" });
  await drill.fill("0");
  await drill.press("Enter");
  await expect(drill).toHaveValue("0 mm");
  await routed(page);
  expect((await plan())!.preferences.routingWeights.room.drillPoint).toBe(0);

  await dialog.getByRole("button", { name: "Reset to defaults" }).click();
  await routed(page);
  expect((await plan())!.preferences.routingWeights.room.drillPoint).toBe(1500);
  await dialog.getByRole("button", { name: "Done" }).click();

  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await routed(page);
  const undone = (await plan())!;
  expect(undone.preferences.routingWeights).toEqual(before!.preferences.routingWeights);
  expect(undone.routes).toEqual(before!.routes);
});
