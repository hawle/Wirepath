import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

const lengthUnit = (page: import("@playwright/test").Page) =>
  page.evaluate(() => window.__wirepath!.plan()?.preferences.lengthUnit);

test("take a Snapshot, edit, then restore it", async ({ page }) => {
  await newSampleProject(page);
  const unit = await lengthUnit(page);

  await page.getByRole("button", { name: "Snapshots" }).click();
  const popover = page.getByRole("dialog", { name: "Snapshots" });
  await expect(popover.getByRole("textbox", { name: "Snapshot name" })).toHaveValue("v1");
  await popover.getByRole("button", { name: "Save Snapshot" }).click();
  await expect(popover.getByRole("listitem")).toContainText("v1");
  await expect(popover.getByRole("listitem")).toContainText("working state from here");
  await expect(popover.getByRole("textbox", { name: "Snapshot name" })).toHaveValue("v2");

  // Edit through the real UI: the project menu's length unit.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Sample house/ }).click();
  await page.getByRole("menuitemradio", { name: "m", exact: true }).click();
  expect(await lengthUnit(page)).toBe("m");

  await page.getByRole("button", { name: "Snapshots" }).click();
  await expect(popover.getByRole("listitem")).toContainText("changed since");

  const asked: string[] = [];
  page.once("dialog", async (dialog) => {
    asked.push(dialog.message());
    await dialog.accept();
  });
  await popover.getByRole("button", { name: "Restore v1" }).click();

  await expect(popover.getByRole("listitem")).toHaveCount(2);
  expect(asked[0]).toContain("Before restoring v1");
  expect(await lengthUnit(page)).toBe(unit);
  await expect(popover.getByRole("listitem").first()).toContainText("Before restoring v1");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});
