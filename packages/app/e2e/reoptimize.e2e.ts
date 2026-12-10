import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

/*
 * Route summary and Re-optimize (#189): the summary sits in the top bar with the routes; Re-optimize
 * runs a full route in the Worker and either proposes it over the current routes (Accept is one
 * undo step) or says nothing better was found.
 */

test.use({ viewport: { width: 1600, height: 900 } });

test("the Route summary shows, and Re-optimize proposes or finds nothing better", async ({ page }) => {
  await newSampleProject(page);
  const summary = page.getByRole("group", { name: "Route summary" });
  await expect(summary).toContainText(/\d+ drills/);
  await expect(summary).toContainText(/\d+% trunk/);

  await page.getByRole("button", { name: /Re-optimize/ }).click();
  const accept = page.getByRole("button", { name: "Accept" });
  const nothing = page.getByText("No better routes found.");
  await expect(accept.or(nothing)).toBeVisible({ timeout: 30_000 });

  if (await accept.isVisible()) {
    await expect(page.locator('[data-routes-layer="preview"]')).toBeVisible();
    await page.screenshot({ path: "/tmp/m4-189-proposal.png" });
    // The proposal changes the routes, or the Circuits' split and phases (#270), or both.
    const proposed = () =>
      page.evaluate(() => {
        const plan = window.__wirepath!.plan()!;
        return JSON.stringify({ routes: plan.routes, circuits: plan.circuits });
      });
    const before = await proposed();
    await accept.click();
    await expect(page.locator('[data-routes-layer="preview"]')).toHaveCount(0);
    expect(await proposed()).not.toBe(before);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await proposed()).toBe(before);
  }
});
