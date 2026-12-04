import { expect, test } from "@playwright/test";
import { hide3d, openStartScreen } from "./helpers.ts";

test("opening and closing the Inspector keeps the plan's zoom and the point at the stage centre", async ({
  page,
}) => {
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "From the sample house" }).click();
  await hide3d(page);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toBeHidden();

  // A face's box relative to the middle of the plan canvas.
  const offset = async () => {
    const stage = (await page.getByRole("img", { name: /floor plan/i }).boundingBox())!;
    const face = (await page.locator('[data-face="wall-face-1"]').boundingBox())!;
    return {
      x: face.x + face.width / 2 - (stage.x + stage.width / 2),
      y: face.y + face.height / 2 - (stage.y + stage.height / 2),
      width: face.width,
    };
  };
  const closed = await offset();

  await page.getByRole("button", { name: "Inspector", exact: true }).click();
  await expect(inspector).toBeVisible();
  await expect.poll(async () => Math.abs((await offset()).x - closed.x) < 1.5).toBe(true);
  const open = await offset();
  expect(open.width).toBeCloseTo(closed.width, 0);
  expect(open.y).toBeCloseTo(closed.y, 0);

  await page.getByRole("button", { name: "Close the Inspector" }).click();
  await expect(inspector).toBeHidden();
  await expect.poll(async () => Math.abs((await offset()).x - closed.x) < 1.5).toBe(true);
});
