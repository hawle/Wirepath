import { expect, test } from "@playwright/test";
import { newSampleProject, routed } from "./helpers.ts";

/*
 * The BOM tab (#261): the sample house's routes give the Cable section; the detached Garage's
 * Feeder has no route, so the banner lists it; Project settings → BOM changes the metres, and
 * Show on plan goes to the Plan tab.
 */

test.use({ viewport: { width: 1600, height: 900 } });

test("the BOM counts the routed cables, follows Project settings → BOM, and shows an unrouted cable", async ({
  page,
}) => {
  await newSampleProject(page);
  await routed(page);
  await page.getByRole("tab", { name: "BOM" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bill of materials" })).toBeVisible();

  const cable = page.getByRole("list", { name: "Totals" }).getByRole("listitem", { name: "Cable" });
  await expect(cable).toContainText(/\d+ m/);
  const metres = async () => Number((await cable.textContent())!.match(/(\d+) m/)![1]);
  const before = await metres();
  expect(before).toBeGreaterThan(0);
  const section = page.getByRole("region", { name: "Cable" });
  await expect(section.getByRole("row", { name: /^MBCu \(NYM-J\) 3×1\.5$/ })).toBeVisible();

  await page.getByRole("button", { name: "Project settings → BOM" }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  await expect(dialog.getByRole("tab", { name: "BOM" })).toHaveAttribute("aria-selected", "true");
  const box = dialog.getByRole("textbox", { name: "Box slack" });
  await box.fill("1 m");
  await box.press("Enter");
  await expect(box).toHaveValue("1000 mm");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(metres).toBeGreaterThan(before);
  await page.keyboard.press("ControlOrMeta+z");
  await routed(page);
  await expect.poll(metres).toBe(before);

  await section.getByRole("button", { name: "MBCu (NYM-J) 3×1.5" }).click();
  await expect(section.getByRole("table", { name: "MBCu (NYM-J) 3×1.5 pieces" })).toBeVisible();
  await page.screenshot({ path: "test-results/bom.png" });
  const banner = page.getByRole("note");
  await expect(banner).toContainText("1 cable has no route and is not counted.");
  await expect(page.getByText(/^From the current routes: \d+ cables, 1 not routed\./)).toBeVisible();
  await banner.getByRole("button", { name: "Show on plan" }).click();
  await expect(page.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
});
