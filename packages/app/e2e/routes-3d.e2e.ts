import { expect, test, type Page } from "@playwright/test";
import { newSampleProject, routed, viewControls } from "./helpers.ts";

/*
 * Routes and Room junction boxes in 3D (#184): the sample house, once routed, shows its cables,
 * Drill points and boxes in the 3D pane; the Routes toggle hides the cables and Drill points and
 * keeps the boxes.
 */

const shown = (page: Page, kind: string) =>
  page.evaluate(
    (kind) =>
      window
        .__wirepath!.view3d()!
        .objects()
        .filter((o) => o.kind === kind && o.visible).length,
    kind,
  );

test("the sample house shows its routes and Room junction boxes in 3D", async ({ page }) => {
  await newSampleProject(page, { with3d: true });
  await routed(page);
  const plan = await page.evaluate(() => window.__wirepath!.plan()!);
  expect(plan.routes.length).toBeGreaterThan(30);

  await expect.poll(() => shown(page, "cable")).toBeGreaterThan(30);
  await expect.poll(() => shown(page, "drill")).toBeGreaterThan(0);
  expect(await shown(page, "box")).toBe(plan.boxes.length);
  await page.getByTestId("panel-3d").screenshot({ path: test.info().outputPath("routes-3d.png") });

  await viewControls(page).getByRole("button", { name: "Routes" }).click();
  await expect.poll(() => shown(page, "cable")).toBe(0);
  expect(await shown(page, "drill")).toBe(0);
  expect(await shown(page, "box")).toBe(plan.boxes.length);

  await viewControls(page).getByRole("button", { name: "Routes" }).click();
  const all = await shown(page, "cable");
  expect(all).toBeGreaterThan(30);

  // Hiding a Circuit in the legend hides its cables in 3D too; Show all brings them back.
  await page.getByRole("button", { name: "Circuits", exact: true }).click();
  const legend = page.getByRole("region", { name: "Circuit legend" });
  await legend.locator("[data-column=lights]").getByRole("button").first().click();
  await expect.poll(() => shown(page, "cable")).toBeLessThan(all);
  await legend.getByRole("button", { name: "Show all" }).click();
  await expect.poll(() => shown(page, "cable")).toBe(all);
});
