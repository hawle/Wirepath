import { expect, test, type Page } from "@playwright/test";
import { newSampleProject, only2d } from "./helpers.ts";

const openings = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!.openings);

test("place a door, drag a window, slide and resize one, then undo", async ({ page }) => {
  await newSampleProject(page);
  await only2d(page);
  // Start from a house without Openings, so every one below is the one just made.
  await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    window.__wirepath!.edit({ type: "deleteOpenings", openingIds: plan.openings.map((o) => o.id) });
    // Select takes a device before an Opening: take the devices away too.
    window.__wirepath!.edit({ type: "deleteDevices", deviceIds: plan.devices.map((d) => d.id) });
  });
  expect(await openings(page)).toEqual([]);

  const face = (await page.locator('[data-face="wall-face-1"]').boundingBox())!;
  const y = face.y + face.height / 2;
  const x = (fraction: number) => face.x + face.width * fraction;

  // O arms the tool and the inspector lists the catalog types.
  await page.keyboard.press("o");
  await expect(page.getByRole("button", { name: /^Door 90/ })).toBeVisible();

  // A click places the catalog width.
  await page.mouse.move(x(0.2), y);
  await page.mouse.down();
  await page.mouse.up();
  expect(await openings(page)).toMatchObject([{ type: "door-90", widthMm: 900, hinge: "left" }]);

  // A drag sets the width: pick a window and cycle its hinge to right with G before placing.
  await page.getByRole("button", { name: /^Window 120/ }).click();
  await page.keyboard.press("g");
  await page.mouse.move(x(0.5), y);
  await page.mouse.down();
  await page.mouse.move(x(0.8), y, { steps: 5 });
  await page.mouse.up();
  const glazing = (await openings(page))[1]!;
  expect(glazing).toMatchObject({ type: "window-120", hinge: "right" });
  expect(glazing.widthMm).toBeGreaterThan(1200);

  // Select slides it along the face, and Undo takes the slide back.
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.mouse.click(x(0.55), y);
  await expect(page.getByRole("heading", { name: "Window 120" })).toBeVisible();
  const before = glazing.offsetMm;
  await page.mouse.move(x(0.55), y);
  await page.mouse.down();
  await page.mouse.move(x(0.7), y, { steps: 5 });
  await page.mouse.up();
  expect((await openings(page))[1]!.offsetMm).toBeGreaterThan(before);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await openings(page))[1]!.offsetMm).toBe(before);

  await page.screenshot({ path: test.info().outputPath("openings.png") });
});
