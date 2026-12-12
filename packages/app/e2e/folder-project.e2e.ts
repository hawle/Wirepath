import { expect, test, type Page } from "@playwright/test";
import {
  failFolderWrites,
  folderFile,
  folderPermissionRequests,
  hide3d,
  installFolderStub,
  lapseFolderPermission,
  newFolderProject,
  pickFolder,
  projectMenu,
  openStartScreen,
  statusBar,
  unsavedDot,
  writeFolderFile,
  openInspector,
} from "./helpers.ts";

const FOLDER = "my-house";

test.beforeEach(async ({ page }) => {
  await installFolderStub(page);
  await openStartScreen(page);
});

const setUnit = (page: Page, unit: "mm" | "cm" | "m") =>
  page.evaluate(
    (u) => window.__wirepath!.edit({ type: "setPreferences", preferences: { lengthUnit: u } }),
    unit,
  );
const unitInMemory = (page: Page) => page.evaluate(() => window.__wirepath!.plan()?.preferences.lengthUnit);
const unitOnDisk = async (page: Page, folder = FOLDER) =>
  (JSON.parse((await folderFile(page, folder, "plan.json"))!) as { preferences: { lengthUnit: string } })
    .preferences.lengthUnit;

test("a new folder project is written at once, and an edit about a second later", async ({ page }) => {
  await newFolderProject(page, FOLDER);
  expect(await unitOnDisk(page)).toBe("mm");
  // No unsaved dot in folder mode: the status bar carries the state.
  await expect(unsavedDot(page)).toBeHidden();

  await setUnit(page, "cm");
  await expect(statusBar(page)).toContainText("Saving…");
  expect(await unitOnDisk(page)).toBe("mm");
  await expect.poll(() => unitOnDisk(page), { timeout: 5000 }).toBe("cm");
  await expect(statusBar(page)).toContainText("Saved");
});

test("plan.json changed behind the app's back: autosave stops, and Reload from disk takes the disk's Plan", async ({
  page,
}) => {
  await newFolderProject(page, FOLDER);
  const onDisk = (await folderFile(page, FOLDER, "plan.json"))!;
  await writeFolderFile(page, FOLDER, "plan.json", onDisk.replace('"lengthUnit": "mm"', '"lengthUnit": "m"'));

  await setUnit(page, "cm");
  const dialog = page.getByRole("alertdialog", { name: "plan.json changed on disk" });
  await expect(dialog).toBeVisible({ timeout: 5000 });
  await expect(statusBar(page)).toContainText("Not saved: plan.json changed on disk");
  expect(await unitOnDisk(page)).toBe("m");

  await dialog.getByRole("button", { name: "Reload from disk" }).click();
  await expect(dialog).toBeHidden();
  expect(await unitInMemory(page)).toBe("m");
  await expect(statusBar(page)).toContainText("Saved");

  // Autosave is back.
  await setUnit(page, "cm");
  await expect.poll(() => unitOnDisk(page), { timeout: 5000 }).toBe("cm");
});

test("plan.json changed behind the app's back: Keep mine overwrites it", async ({ page }) => {
  await newFolderProject(page, FOLDER);
  const onDisk = (await folderFile(page, FOLDER, "plan.json"))!;
  await writeFolderFile(page, FOLDER, "plan.json", onDisk.replace('"lengthUnit": "mm"', '"lengthUnit": "m"'));

  await setUnit(page, "cm");
  const dialog = page.getByRole("alertdialog", { name: "plan.json changed on disk" });
  await dialog.getByRole("button", { name: "Keep mine (overwrite)" }).click({ timeout: 5000 });
  await expect(dialog).toBeHidden();
  await expect.poll(() => unitOnDisk(page), { timeout: 5000 }).toBe("cm");
  await expect(statusBar(page)).toContainText("Saved");
});

test("a failing write shows Not saved with Retry and Download .zip; edits still apply in memory", async ({
  page,
}) => {
  await newFolderProject(page, FOLDER);
  await failFolderWrites(page, true);

  await setUnit(page, "cm");
  await expect(statusBar(page)).toContainText("Not saved:", { timeout: 5000 });
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();

  // Edits go on in memory, and nothing reaches the disk.
  await setUnit(page, "m");
  expect(await unitInMemory(page)).toBe("m");
  expect(await unitOnDisk(page)).toBe("mm");

  const download = page.waitForEvent("download");
  await statusBar(page).getByRole("button", { name: "Download .zip" }).click();
  expect((await download).suggestedFilename()).toBe("sample-house.zip");

  await failFolderWrites(page, false);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(statusBar(page)).toContainText("Saved");
  expect(await unitOnDisk(page)).toBe("m");
});

test("after a reload the recent project reopens in one click, asking for permission again", async ({
  page,
}) => {
  await newFolderProject(page, FOLDER);
  await setUnit(page, "cm");
  await expect.poll(() => unitOnDisk(page), { timeout: 5000 }).toBe("cm");
  await expect(statusBar(page)).toContainText("Saved");

  await lapseFolderPermission(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  await page.getByRole("button", { name: "Reopen Sample house" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await hide3d(page);
  expect(await folderPermissionRequests(page)).toBe(1);
  expect(await unitInMemory(page)).toBe("cm");

  // Writing works again after the permission was given.
  await setUnit(page, "m");
  await expect.poll(() => unitOnDisk(page), { timeout: 5000 }).toBe("m");
});

test("closing a folder project with a change still waiting saves it first, without asking", async ({
  page,
}) => {
  await newFolderProject(page, FOLDER);
  page.once("dialog", (dialog) => {
    throw new Error(`unexpected dialog: ${dialog.message()}`);
  });
  await setUnit(page, "cm");
  await page
    .getByRole("button", { name: /Sample house/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Close project" }).click();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  expect(await unitOnDisk(page)).toBe("cm");
});

test("a zip project is saved to an empty folder, then autosaves and reopens as the recent project", async ({
  page,
}) => {
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "From the sample house" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await hide3d(page);

  // A folder with files is refused, with a way to pick another.
  await writeFolderFile(page, "taken", "notes.txt", "x");
  await pickFolder(page, "taken");
  await projectMenu(page, "Sample house").click();
  await page.getByRole("menuitem", { name: "Save to folder…" }).click();
  const refused = page.getByRole("alertdialog", { name: "That folder is not empty" });
  await expect(refused).toBeVisible();
  await pickFolder(page, "moved");
  await refused.getByRole("button", { name: "Pick another folder" }).click();
  await expect(statusBar(page)).toContainText("Saved");
  expect(await folderFile(page, "moved", "plan.json")).not.toBeNull();
  expect(await folderFile(page, "taken", "plan.json")).toBeNull();

  // Now a folder project: autosave, and Download .zip stays.
  await projectMenu(page, "Sample house").click();
  await expect(page.getByRole("menuitem", { name: "Save to folder…" })).toBeHidden();
  await expect(page.getByRole("menuitem", { name: "Download .zip" })).toBeVisible();
  await page.keyboard.press("Escape");
  await setUnit(page, "cm");
  await expect.poll(() => unitOnDisk(page, "moved"), { timeout: 5000 }).toBe("cm");

  await page.reload();
  await page.getByRole("button", { name: "Reopen Sample house" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await hide3d(page);
  expect(await unitInMemory(page)).toBe("cm");
});

test("cancelling the folder picker leaves a zip project unchanged", async ({ page }) => {
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "From the sample house" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { showDirectoryPicker: () => Promise<never> }).showDirectoryPicker = () =>
      Promise.reject(new DOMException("cancelled", "AbortError"));
  });
  await projectMenu(page, "Sample house").click();
  await page.getByRole("menuitem", { name: "Save to folder…" }).click();
  await projectMenu(page, "Sample house").click();
  await expect(page.getByRole("menuitem", { name: "Save to folder…" })).toBeVisible();
});
