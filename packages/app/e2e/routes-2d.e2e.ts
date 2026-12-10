import { expect, test, type Page } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

/*
 * Routes in 2D (#183): the sample house is routed in the Worker and drawn on the plan, and the
 * main thread runs no task over 100 ms while routing (PRD #172 "Worker" budgets). Long tasks are
 * read with a PerformanceObserver. The edit's own task (the edit and its render, which routing does
 * not add to) is left out: what counts is every task from the edit's end until the Routes are in.
 * Run with E2E_PREVIEW=1 for a production build's numbers.
 */

declare global {
  interface Window {
    __longTasks?: { start: number; ms: number }[];
    __editAt?: number;
  }
}

const routing = (page: Page) => page.evaluate(() => window.__wirepath!.routing().running);
const routeCount = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!.routes.length);

test(
  "the sample house shows its routes in 2D, routed off the main thread",
  { tag: "@timing" },
  async ({ page }) => {
    await page.addInitScript(() => {
      window.__longTasks = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          window.__longTasks!.push({ start: entry.startTime, ms: entry.duration });
      }).observe({ type: "longtask", buffered: true });
    });
    await newSampleProject(page);

    // Opening routes the cables with no saved Route (all of them, in the sample).
    await expect.poll(() => routeCount(page)).toBeGreaterThan(30);
    await expect.poll(() => routing(page)).toBe(false);
    const layer = page.locator("[data-routes-layer]");
    await expect(layer).toBeVisible();
    expect(await layer.locator("[data-cable][data-kind=attic]").count()).toBeGreaterThan(0);
    expect(await layer.locator("[data-cable][data-kind=wall]").count()).toBeGreaterThan(0);
    expect(await layer.locator("[data-drill-point]").count()).toBeGreaterThan(0);
    await expect(layer.getByText(/^Crossing · \d+$/)).toBeVisible();

    // A committed edit runs a full route in the Worker; the main thread stays responsive.
    // E2E_CPU_THROTTLE=4 slows the main thread down as a slower CI machine would.
    const throttle = Number(process.env.E2E_CPU_THROTTLE ?? 1);
    if (throttle > 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    }
    await page.evaluate(() => {
      window.__editAt = performance.now();
      window.__wirepath!.edit({ type: "setProjectName", name: "Routed" });
    });
    await expect.poll(() => routing(page), { timeout: 10_000 }).toBe(false);
    const longest = await page.evaluate(() =>
      Math.max(0, ...window.__longTasks!.filter((t) => t.start > window.__editAt!).map((t) => t.ms)),
    );
    console.log(`longest main-thread task while routing: ${Math.round(longest)} ms`);
    expect(longest).toBeLessThan(100);
    await page.screenshot({ path: test.info().outputPath("routes-2d.png") });

    // The Routes toggle takes them off the plan.
    await page.getByRole("button", { name: "Routes", exact: true }).click();
    await expect(layer).toHaveCount(0);
  },
);
