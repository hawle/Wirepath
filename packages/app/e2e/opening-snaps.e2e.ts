import { expect, test, type Page } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

const openings = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!.openings);

test("jambs snap while placing, Alt turns it off, and a too-tall Opening is flagged", async ({ page }) => {
  await newSampleProject(page);
  await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    window.__wirepath!.edit({ type: "deleteOpenings", openingIds: plan.openings.map((o) => o.id) });
  });

  const face = (await page.locator('[data-face="wall-face-1"]').boundingBox())!;
  const y = face.y + face.height / 2;
  const snap = page.getByLabel("Snap");

  // O arms the tool. Sweeping along the face, the status bar names the snap the jamb is on.
  await page.keyboard.press("o");
  await page.mouse.move(face.x + face.width * 0.5, y);
  let named = false;
  for (let px = 0; px < 12 && !named; px++) {
    await page.mouse.move(face.x + face.width * 0.5 + px, y);
    named = (await snap.count()) > 0;
  }
  expect(named).toBe(true);
  await expect(snap).toHaveText(/Endpoint|Other jamb|Wall gap|5 cm step/);

  // With Alt held nothing snaps and the status bar says so.
  await page.keyboard.down("Alt");
  await page.mouse.move(face.x + face.width * 0.5 + 3, y);
  await expect(snap).toHaveText("Snapping off");
  await page.keyboard.up("Alt");

  // A snapped click lands on a 5 cm multiple or a target: whole millimetres, within the face.
  await page.mouse.click(face.x + face.width * 0.3, y);
  const [door] = await openings(page);
  expect(door).toMatchObject({ type: "door-90", widthMm: 900 });
  await page.screenshot({ path: test.info().outputPath("opening-snap.png") });

  // An Opening above the ceiling gets the amber marker and a Warning.
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.evaluate((id) => {
    window.__wirepath!.edit({ type: "updateOpening", openingId: id, changes: { heightMm: 9000 } });
  }, door!.id);
  await expect(page.locator('[data-warning="opening-taller-than-room"]')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("opening-warning.png") });
});
