import { expect, test, type Page } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

async function waitFor3d(page: Page) {
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
}

/** Let the camera come to rest (it opens on an animated move), then give a device that is on screen and where. */
async function aDeviceOnScreen(page: Page) {
  await page.waitForTimeout(800);
  return page.evaluate(() => {
    const api = window.__wirepath!.view3d()!;
    for (const o of api.objects()) {
      if (o.kind !== "device") continue;
      const at = api.screenPoint(o.name);
      if (at !== null) return { id: o.id, at };
    }
    return null;
  });
}

test("clicking a device's projected position selects it, in the inspector too; empty space clears", async ({
  page,
}) => {
  await newSampleProject(page, { with3d: true });
  await waitFor3d(page);
  const device = await aDeviceOnScreen(page);
  expect(device).not.toBeNull();
  await page.mouse.click(device!.at.x, device!.at.y);
  await expect
    .poll(() => page.evaluate(() => window.__wirepath!.selection()))
    .toEqual([{ kind: "device", id: device!.id }]);
  await expect(page.getByRole("complementary", { name: "Inspector" })).toContainText(
    /socket|switch|light|board/i,
  );
  // A click on the empty ground corner clears it.
  const box = (await page.getByTestId("panel-3d").locator("canvas").boundingBox())!;
  await page.mouse.click(box.x + 4, box.y + box.height - 4);
  await expect.poll(() => page.evaluate(() => window.__wirepath!.selection())).toEqual([]);
});

test("a right-click without moving lists what is under the cursor, in rank order; clicking a row selects it; Esc closes", async ({
  page,
}) => {
  await newSampleProject(page, { with3d: true });
  await waitFor3d(page);
  const device = await aDeviceOnScreen(page);
  await page.mouse.click(device!.at.x, device!.at.y, { button: "right" });
  const menu = page.getByRole("menu", { name: "Objects under the cursor" });
  await expect(menu).toBeVisible();
  const rows = menu.getByRole("menuitem");
  expect(await rows.count()).toBeGreaterThan(1);
  await expect(rows.first()).toContainText(" · ");
  // Hovering a row highlights its object in the scene.
  await rows.nth(1).hover();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window.__wirepath!.view3d()!.three.scene as { getObjectByName(n: string): unknown }).getObjectByName(
          "hover-highlight",
        ) === undefined
          ? 0
          : 1,
      ),
    )
    .toBe(1);
  const second = await rows.nth(1).textContent();
  await rows.nth(1).click();
  await expect(menu).toBeHidden();
  const selected = await page.evaluate(() => window.__wirepath!.selection());
  expect(selected).toHaveLength(1);
  expect(selected[0]!.id).not.toBe(device!.id);
  expect(second).toContain(" · ");

  await page.mouse.click(device!.at.x, device!.at.y, { button: "right" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  // Esc only closed the menu.
  expect(await page.evaluate(() => window.__wirepath!.selection())).toHaveLength(1);
});

test("right-drag pans instead of opening the menu", async ({ page }) => {
  await newSampleProject(page, { with3d: true });
  await waitFor3d(page);
  const device = await aDeviceOnScreen(page);
  await page.mouse.move(device!.at.x, device!.at.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(device!.at.x + 40, device!.at.y + 20, { steps: 4 });
  await page.mouse.up({ button: "right" });
  await expect(page.getByRole("menu", { name: "Objects under the cursor" })).toBeHidden();
});

test("selecting a hidden upper-Level object in 2D widens Show Levels up to … and it stays", async ({
  page,
}) => {
  await newSampleProject(page, { with3d: true });
  await waitFor3d(page);
  const ids = await page.evaluate(() => {
    const hook = window.__wirepath!;
    const ground = hook.plan()!.levels[0]!;
    hook.edit({
      type: "addLevel",
      level: { name: "First floor", elevationMm: ground.elevationMm + 3000, ceilingHeightMm: 2500 },
    });
    const levelId = hook.plan()!.levels.at(-1)!.id;
    const q = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    hook.edit({
      type: "addWallFaces",
      levelId,
      faces: q.map((a, i) => ({ a, b: q[(i + 1) % 4]! })),
    });
    const face = hook.plan()!.wallFaces.find((f) => f.levelId === levelId)!;
    return { ground: ground.id, top: levelId, face: face.id };
  });
  const picker = page.getByRole("toolbar", { name: "3D camera" }).getByLabel("Show Levels up to");
  await picker.selectOption(ids.ground);
  await page.evaluate((id) => window.__wirepath!.select([{ kind: "face", id }]), ids.face);
  await expect(picker).toHaveValue(ids.top);
  // The setting stays after deselecting.
  await page.evaluate(() => window.__wirepath!.select([]));
  await expect(picker).toHaveValue(ids.top);
});
