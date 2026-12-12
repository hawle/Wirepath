import { expect, test } from "@playwright/test";
import { newSampleProject, routed } from "./helpers.ts";

/* Routing settings (#192), in Project settings (#261): edit a weight, every cable re-routes, Undo restores. */

test("a weight change re-routes everything and Undo brings the routes back", async ({ page }) => {
  await newSampleProject(page);
  await routed(page);
  const plan = () => page.evaluate(() => window.__wirepath!.plan());
  const before = await plan();

  await page.getByRole("button", { name: /Sample house/ }).click();
  await page.getByRole("menuitem", { name: "Project settings…" }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  // It opens on its first section, Rules (#268); Routing is the last.
  await expect(dialog.getByRole("tab", { name: "Supply" })).toHaveAttribute("aria-selected", "true");
  await dialog.getByRole("tab", { name: "Routing" }).click();
  await expect(dialog.getByRole("tab", { name: "Routing" })).toHaveAttribute("aria-selected", "true");
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/routing-settings.png" });

  const drill = dialog.getByRole("textbox", { name: "Rooms, Drill point" });
  await drill.fill("0");
  await drill.press("Enter");
  await expect(drill).toHaveValue("0 mm");
  await routed(page);
  expect((await plan())!.preferences.routingWeights.room.drillPoint).toBe(0);

  await dialog.getByRole("button", { name: "Reset to defaults" }).click();
  await routed(page);
  expect((await plan())!.preferences.routingWeights.room.drillPoint).toBe(1500);
  await dialog.getByRole("button", { name: "Done" }).click();

  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await routed(page);
  const undone = (await plan())!;
  expect(undone.preferences.routingWeights).toEqual(before!.preferences.routingWeights);
  expect(undone.routes).toEqual(before!.routes);
});

/* The attic area settings (#314): Keep-out for attic outside any area moves routes into the drawn areas. */
test("Attic outside any area set to Keep-out moves routes, and the Route summary shows it", async ({
  page,
}) => {
  await newSampleProject(page);
  await routed(page);
  const routes = () => page.evaluate(() => JSON.stringify(window.__wirepath!.plan()!.routes));
  /** Each routed cable's path, as its Route legs' points. */
  const paths = () =>
    page.evaluate(() => {
      const plan = window.__wirepath!.plan()!;
      const legs = new Map(plan.routeLegs.map((l) => [l.id, l.path]));
      return Object.fromEntries(
        plan.routes.map((r) => [r.cableId, JSON.stringify(r.legIds.map((id) => legs.get(id)))]),
      );
    });
  const attic = () => page.evaluate(() => window.__wirepath!.plan()!.preferences.routingWeights.attic);
  const before = await routes();
  const pathsBefore = await paths();

  await page.getByRole("button", { name: /Sample house/ }).click();
  await page.getByRole("menuitem", { name: "Project settings…" }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  await dialog.getByRole("tab", { name: "Routing" }).click();
  const outside = dialog.getByRole("combobox", { name: "Attic outside any area" });
  await expect(outside).toHaveValue("neutral");
  await outside.selectOption("keep-out");
  await expect.poll(routes).not.toBe(before);
  await routed(page);
  expect(await attic()).toMatchObject({ outsideAreas: "keep-out", allowCrossings: true });
  // Cables routed both times run elsewhere: routes moved, not only went.
  const pathsAfter = await paths();
  const moved = Object.keys(pathsAfter).filter(
    (id) => id in pathsBefore && pathsBefore[id] !== pathsAfter[id],
  );
  expect(moved.length).toBeGreaterThan(0);
  await expect(page.locator("[data-route-summary] [data-change]")).toBeVisible();

  // Crossings off: the Avoid cost still prices the short ways to the Drops, so it stays editable.
  const keepOut = await routes();
  await dialog.getByRole("switch", { name: "Allow Crossings of Avoid areas" }).click();
  await expect.poll(routes).not.toBe(keepOut);
  expect(await attic()).toMatchObject({ outsideAreas: "keep-out", allowCrossings: false });
  await expect(dialog.getByRole("textbox", { name: "Attic, Avoid area" })).toBeEnabled();
  await page.screenshot({ path: "test-results/routing-settings-attic.png" });
});
