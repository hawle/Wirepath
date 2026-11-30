import { expect, test, type Page } from "@playwright/test";
import { newSampleProject, only2d } from "./helpers.ts";

const faceOf = (page: Page, id: string) =>
  page.evaluate((faceId) => window.__wirepath!.plan()!.wallFaces.find((f) => f.id === faceId)!, id);

test("a face drags straight across by its midpoint handle, and the inspector takes exact sizes", async ({
  page,
}) => {
  await newSampleProject(page);
  await only2d(page);
  // A long horizontal face with no Openings on it.
  const id = await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const busy = new Set(plan.openings.map((o) => o.wallFaceId));
    const faces = plan.wallFaces.filter((f) => f.a.y === f.b.y && !busy.has(f.id));
    faces.sort((f, g) => Math.abs(g.b.x - g.a.x) - Math.abs(f.b.x - f.a.x));
    return faces[0]!.id;
  });
  const before = await faceOf(page, id);

  // Click the face a quarter along to select it; its midpoint handle shows.
  await page.keyboard.press("v");
  const line = (await page.locator(`[data-face="${id}"]`).boundingBox())!;
  await page.mouse.click(line.x + line.width * 0.25, line.y + line.height / 2);
  const handle = page.locator(`[data-face-handle="${id}"]`);
  await expect(handle).toBeVisible();

  // Drag the handle down and sideways: the face moves straight down only.
  const h = (await handle.boundingBox())!;
  const x = h.x + h.width / 2;
  const y = h.y + h.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 15, { steps: 4 });
  await page.mouse.move(x + 40, y + 30, { steps: 4 });
  await page.screenshot({ path: test.info().outputPath("face-drag.png") });
  await page.mouse.up();
  const moved = await faceOf(page, id);
  expect(moved.a.x).toBe(before.a.x);
  expect(moved.b.x).toBe(before.b.x);
  expect(moved.a.y).toBe(moved.b.y);
  expect(moved.a.y).toBeGreaterThan(before.a.y);

  // The inspector: type a length 30 cm shorter, in metres.
  const target = Math.abs(moved.b.x - moved.a.x) - 300;
  const inspector = page.getByRole("region", { name: "Wall face" });
  const length = inspector.getByRole("textbox", { name: "Length" });
  await length.fill(`${target / 1000}m`);
  await length.press("Enter");
  const sized = await faceOf(page, id);
  expect(Math.abs(sized.b.x - sized.a.x)).toBe(target);
  await expect(length).toHaveValue(`${target} mm`);
  await page.screenshot({ path: test.info().outputPath("face-inspector.png") });
});
