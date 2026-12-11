import { expect, test, type Page } from "@playwright/test";
import { newSampleProject, routed, unsavedDot } from "./helpers.ts";

const unit = (page: Page) => page.evaluate(() => window.__wirepath!.plan()?.preferences.lengthUnit);

const editUnit = async (page: Page) => {
  await page.evaluate(() =>
    window.__wirepath!.edit({ type: "setPreferences", preferences: { lengthUnit: "cm" } }),
  );
  await routed(page);
  // The background copy is written about half a second after the change.
  await page.waitForTimeout(1500);
};

/** Edit a new sample project, wait for its background copy, and reload (the leave prompt is accepted). */
async function editAndReload(page: Page) {
  await newSampleProject(page);
  await editUnit(page);
  page.once("dialog", (dialog) => void dialog.accept());
  await page.reload({ waitUntil: "load" });
}

test("a zip project: edit, reload, Restore brings the edit back, still unsaved", async ({ page }) => {
  await editAndReload(page);
  await expect(page.getByText(/Unsaved changes in Sample house/)).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await page.waitForFunction(() => window.__wirepath !== undefined);
  expect(await unit(page)).toBe("cm");
  await expect(unsavedDot(page)).toBeVisible();
});

test("Discard removes the offer for good", async ({ page }) => {
  await editAndReload(page);
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByText(/Unsaved changes in/)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  await expect(page.getByText(/Unsaved changes in/)).toBeHidden();
});

test("a downloaded project leaves no copy behind", async ({ page }) => {
  await newSampleProject(page);
  await editUnit(page);
  const download = page.waitForEvent("download");
  await page.keyboard.press("Control+s");
  await download;
  await expect(unsavedDot(page)).toBeHidden();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  await expect(page.getByText(/Unsaved changes in/)).toBeHidden();
});

test("the copy of project A survives opening and editing project B, and both are offered", async ({
  page,
}) => {
  await editAndReload(page);
  await expect(page.getByText(/Unsaved changes in Sample house/)).toBeVisible();
  // Ignore A's offer, start another project and edit it.
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await page.waitForFunction(() => window.__wirepath !== undefined);
  await editUnit(page);
  page.once("dialog", (dialog) => void dialog.accept());
  await page.reload({ waitUntil: "load" });
  await expect(page.getByText(/Unsaved changes in Sample house/)).toBeVisible();
  await expect(page.getByText(/Unsaved changes in (?!Sample house)/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(2);
  // Discarding one leaves the other.
  await page.getByRole("button", { name: "Discard" }).first().click();
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(1);
});
