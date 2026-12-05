import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

test("Circuit diagram: docked inspector, Move down pins the order; the Box tool places a box", async ({
  page,
}) => {
  await newSampleProject(page);
  const placed = () =>
    page.evaluate(() => window.__wirepath!.plan()!.boxes.filter((b) => /^box-\d+$/.test(b.id)).length);

  // Place a box in 2D with the Box tool (B), in the middle of the canvas.
  await page.keyboard.press("b");
  await expect(page.getByRole("button", { name: "Box" })).toHaveAttribute("aria-pressed", "true");
  const canvas = (await page.getByRole("img", { name: /floor plan/i }).boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  // The ghost of the box that a click would place.
  await expect(page.locator('[data-tool-overlay="box"] rect.fill-\\(--color-accent\\)\\/30')).toHaveCount(1);
  await page.screenshot({ path: "/tmp/s180/ghost.png" });
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect.poll(placed).toBeGreaterThan(0);
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "Circuit diagram" }).click();
  const l3 = page.getByRole("group", { name: /^L3 / });
  await l3.getByRole("listitem", { name: "1, Bedroom 1 box" }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { level: 2, name: "Bedroom 1 box" })).toBeVisible();
  await page.screenshot({ path: "/tmp/s180/diagram.png" });
  await inspector.getByRole("button", { name: "Move down" }).click();
  await expect(l3.getByRole("listitem").first()).toHaveAttribute("aria-label", "1, Bedroom 3 box");
  await page.screenshot({ path: "/tmp/s180/moved.png" });
});
