import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

test("Circuits page: docked Inspector, Move down locks the order; the Box tool places a box", async ({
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
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect.poll(placed).toBeGreaterThan(0);
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "Circuits" }).click();
  await page.getByRole("button", { name: /^Show L3 .* in the Inspector$/ }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const wiring = inspector.getByRole("region", { name: "Wiring" });
  await expect(inspector.getByRole("region", { name: "Load" })).toContainText("Assessed load");
  await wiring.getByRole("listitem", { name: "1, Bedroom 1 box" }).getByText("Bedroom 1 box").click();
  await expect(inspector.getByRole("heading", { level: 2, name: "Bedroom 1 box" })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/box.png` });
  await inspector.getByRole("button", { name: "Move down" }).click();
  await inspector.getByRole("button", { name: /^L3 / }).click();
  await expect(wiring.getByRole("listitem").first()).toHaveAttribute("aria-label", "1, Bedroom 3 box");
  await expect(wiring.getByText("Order locked")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/circuit.png` });
});
