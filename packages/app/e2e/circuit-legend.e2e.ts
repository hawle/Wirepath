import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

/* The Circuit legend in the bottom drawer (#185): the peek line, hide, show only, and the plan following. */

test("the legend hides Circuits and the plan follows", async ({ page }) => {
  await newSampleProject(page);
  const layer = page.locator("[data-routes-layer]");
  await expect(layer.locator("[data-cable]").first()).toBeVisible();
  const cablesBefore = await layer.locator("[data-cable]").count();

  const summary = page.getByTestId("legend-summary");
  await expect(summary).toHaveText(/^all \d+ shown$/);
  await page.getByRole("button", { name: "Circuits", exact: true }).click();
  const legend = page.getByRole("region", { name: "Circuit legend" });
  await expect(legend).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: "test-results/legend-open.png" });

  await legend.getByRole("group", { name: "Lights" }).getByRole("button").first().click();
  await expect(summary).toHaveText(/^\d+ of \d+ shown$/);
  expect(await layer.locator("[data-cable]").count()).toBeLessThan(cablesBefore);

  await legend.getByRole("group", { name: "Sockets" }).getByRole("button").first().dblclick();
  const colours = await layer
    .locator("[data-cable]")
    .evaluateAll((els) => new Set(els.map((e) => e.getAttribute("stroke"))).size);
  expect(colours).toBe(1);

  await legend.getByRole("button", { name: "Show all" }).click();
  await expect(summary).toHaveText(/^all \d+ shown$/);
  expect(await layer.locator("[data-cable]").count()).toBe(cablesBefore);
});
