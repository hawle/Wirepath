import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

test("Attic mode shades the headroom, and the Eave face tool marks and clears eaves", async ({ page }) => {
  await newSampleProject(page);

  // PageUp from the top Level enters Attic mode: attic tools, headroom bands, Roof and attic open.
  await page.keyboard.press("PageUp");
  await expect(page.getByRole("button", { name: "Attic", exact: false }).first()).toBeVisible();
  await expect(page.locator('[data-headroom="eaves"]')).toBeVisible();
  // The sample's roof (40 degrees, a 600 mm Knee wall) has no band below 0.5 m of headroom.
  for (const band of ["crawl", "walk"]) {
    await expect(page.locator(`[data-band="${band}"]`)).toHaveCount(1);
  }
  await expect(page.locator('[data-band="none"]')).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Roof and attic" })).toHaveAttribute("open", "");
  await page.screenshot({ path: "/tmp/m2-tickets/attic-69.png" });

  // A floor-only key does nothing here.
  await page.keyboard.press("w");
  await expect(page.getByRole("heading", { name: "Select" })).toBeVisible();

  // Flat roof: one band everywhere.
  await page.getByRole("combobox", { name: "Roof" }).selectOption("flat");
  await expect(page.locator('[data-headroom="uniform"]')).toBeVisible();
  await page.getByRole("combobox", { name: "Roof" }).selectOption("gable");

  // Unmark every Eave face with the tool: the Warning appears and its row re-arms the tool.
  await page.keyboard.press("e");
  await expect(page.getByRole("heading", { name: "Eave face" })).toBeVisible();
  const eaveIds = await page.evaluate(() =>
    window.__wirepath!.plan()!.levels[0]!.roof!.eaveWallFaceIds!.slice(),
  );
  for (const id of eaveIds) {
    const box = await page.locator(`[data-face="${id}"]`).boundingBox();
    // The face's middle; a horizontal or vertical line has a thin box.
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
  }
  await expect(page.locator("[data-headroom]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Warnings \(\d+\)$/ }).click();
  await page.getByRole("button", { name: /Roof has no eaves/ }).click();
  await expect(page.getByRole("heading", { name: "Eave face" })).toBeVisible();
});
