import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { zipSync } from "fflate";

/** Steps shared by the specs. Add the ones a second spec needs here. */

/** The engine's v1 sample plan, to build a project from an older schema. */
export const SAMPLE_V1 = readFileSync(
  new URL("../../engine/test/fixtures/sample-v1.json", import.meta.url),
  "utf8",
);

/** A .zip as the file picker would give it, from `{ path: text }`. */
export function zipFile(name: string, files: Record<string, string>) {
  const entries = Object.fromEntries(Object.entries(files).map(([p, text]) => [p, Buffer.from(text)]));
  return { name, mimeType: "application/zip", buffer: Buffer.from(zipSync(entries)) };
}

/** The start screen, with the test hook ready. */
export async function openStartScreen(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "New project" })).toBeVisible();
  await page.waitForFunction(() => window.__wirepath !== undefined);
}

/** A new project from the sample house, open in the Workbench. */
export async function newSampleProject(page: Page) {
  await openStartScreen(page);
  await page.getByRole("button", { name: "From the sample house" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
}

/** Open a .zip from the start screen. */
export async function openZip(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByLabel("Choose a .zip file").setInputFiles(file);
}

/** The project menu's button, named after the project. */
export const projectMenu = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(name) });

/** The marker for changes not yet downloaded. */
export const unsavedDot = (page: Page) => page.getByRole("img", { name: "Unsaved changes" });
