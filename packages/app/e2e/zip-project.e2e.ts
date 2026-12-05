import { expect, test } from "@playwright/test";
import {
  SAMPLE_V1,
  newSampleProject,
  openStartScreen,
  openZip,
  projectMenu,
  unsavedDot,
  zipFile,
  openInspector,
  routed,
} from "./helpers.ts";

test("a zip project: edit, download, close, open the .zip and see the edit", async ({ page }, testInfo) => {
  await newSampleProject(page);
  await expect(unsavedDot(page)).toBeHidden();

  await page.evaluate(() =>
    window.__wirepath!.edit({ type: "setPreferences", preferences: { lengthUnit: "cm" } }),
  );
  await expect(unsavedDot(page)).toBeVisible();
  // The edit's Routes arrive from the Worker a moment later; download them too.
  await routed(page);

  await projectMenu(page, "Sample house").click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /^Download \.zip/ }).click();
  const file = testInfo.outputPath("sample-house.zip");
  await (await download).saveAs(file);
  await expect(unsavedDot(page)).toBeHidden();

  // Saved, so closing does not ask.
  page.once("dialog", (dialog) => {
    throw new Error(`unexpected dialog: ${dialog.message()}`);
  });
  await projectMenu(page, "Sample house").click();
  await page.getByRole("menuitem", { name: "Close project" }).click();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();

  await openZip(page, file);
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await expect(unsavedDot(page)).toBeHidden();
  expect(await page.evaluate(() => window.__wirepath!.plan()?.preferences.lengthUnit)).toBe("cm");
});

test("Ctrl+S downloads the .zip", async ({ page }) => {
  await newSampleProject(page);
  await page.evaluate(() =>
    window.__wirepath!.edit({ type: "setPreferences", preferences: { lengthUnit: "m" } }),
  );
  const download = page.waitForEvent("download");
  await page.keyboard.press("Control+s");
  expect((await download).suggestedFilename()).toBe("sample-house.zip");
  await expect(unsavedDot(page)).toBeHidden();
});

test("closing the project asks first while there are unsaved changes", async ({ page }) => {
  await newSampleProject(page);
  await page.evaluate(() =>
    window.__wirepath!.edit({ type: "setPreferences", preferences: { lengthUnit: "m" } }),
  );
  const asked: string[] = [];
  page.once("dialog", async (dialog) => {
    asked.push(dialog.message());
    await dialog.dismiss();
  });
  await projectMenu(page, "Sample house").click();
  await page.getByRole("menuitem", { name: "Close project" }).click();
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
});

test("the leave warning fires only with unsaved changes", async ({ browser }) => {
  const leavesWithPrompt = async (edit: boolean) => {
    const page = await browser.newPage();
    await newSampleProject(page);
    if (edit) {
      await page.evaluate(() =>
        window.__wirepath!.edit({ type: "setPreferences", preferences: { lengthUnit: "cm" } }),
      );
    }
    // The browser only asks after the user has touched the page.
    await page.getByRole("img", { name: "Ground floor plan" }).click();
    // Leaving the page by navigating: the browser's prompt, if there is one, cancels the navigation.
    let prompted = false;
    page.on("dialog", async (dialog) => {
      prompted = dialog.type() === "beforeunload";
      await dialog.dismiss();
    });
    await page.goto("about:blank").catch(() => {});
    await page.close();
    return prompted;
  };
  expect(await leavesWithPrompt(false)).toBe(false);
  expect(await leavesWithPrompt(true)).toBe(true);
});

test("a zip with an invalid plan.json shows every error with its JSON path, and Back returns to the start", async ({
  page,
}) => {
  await openStartScreen(page);
  await openZip(
    page,
    zipFile("broken.zip", { "plan.json": JSON.stringify({ ...JSON.parse(SAMPLE_V1), schemaVersion: 2 }) }),
  );
  const error = page.getByRole("alert");
  await expect(error.getByRole("heading", { name: "This project could not be opened" })).toBeVisible();
  await expect(error.getByRole("listitem").first()).toContainText(/^[\w.[\]]+:/);
  expect(await error.getByRole("listitem").count()).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Back to start" }).click();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
});

test("a zip from a newer Wirepath says it needs a newer Wirepath", async ({ page }) => {
  await openStartScreen(page);
  await openZip(page, zipFile("future.zip", { "plan.json": JSON.stringify({ schemaVersion: 99 }) }));
  await expect(page.getByRole("alert")).toContainText("newer Wirepath");
});

test("a v1 zip opens upgraded, with the notice, and is unsaved until it is downloaded", async ({ page }) => {
  await openStartScreen(page);
  await openZip(page, zipFile("old.zip", { "plan.json": SAMPLE_V1 }));
  await expect(page.getByRole("status")).toHaveText(/Upgraded\. The original is kept as a Snapshot\./);
  await expect(unsavedDot(page)).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByRole("status")).toBeHidden();
});
