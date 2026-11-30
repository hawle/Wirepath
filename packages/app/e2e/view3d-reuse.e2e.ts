import { expect, test, type Page } from "@playwright/test";
import { openHouse, type House } from "./helpers.ts";

/*
 * The 3D scene is rebuilt from the one on screen, reusing every part whose Plan objects are
 * unchanged (#140). After a drag, that reused scene must draw exactly what a scene built from
 * nothing draws: turning the 3D panel off and on builds it from nothing, at the same camera.
 * And the replaced parts' geometry is freed on the GPU too, not only in the scene.
 */

test("the GPU's geometry count stays flat over 100 previews of a face drag", async ({ page }) => {
  // 100 software-rendered WebGL frames in one evaluate: about 10 s alone, over 30 s when other
  // specs (or other agents' runs) share the CPU. The wait is real work, not a hang.
  test.slow();
  await openHouse(page, "sample");
  const counts = await page.evaluate(async () => {
    const hook = window.__wirepath!;
    const view = hook.view3d()!;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await frame();
    await frame();
    const start = view.renderer().geometries;
    const face = hook.plan()!.walls.filter((w) => w.faceIds.length === 2)[3]!.faceIds[0]!;
    hook.gesture.begin();
    for (let k = 0; k < 100; k++) {
      hook.gesture.preview({ type: "moveFace", faceId: face, distanceMm: 5 + (k % 40) * 5, preview: true });
      await frame();
    }
    const during = view.renderer().geometries;
    hook.gesture.cancel();
    await frame();
    await frame();
    return { start, during, end: view.renderer().geometries };
  });
  expect(counts.start).toBeGreaterThan(50);
  expect(Math.abs(counts.during - counts.start)).toBeLessThanOrEqual(10);
  expect(counts.end).toBe(counts.start);
});

const canvas = (page: Page) => page.getByTestId("panel-3d").locator("canvas");

/** A face drag and a device drag through the test hook, committed like the Select tool's. */
async function dragAFaceAndADevice(page: Page) {
  await page.evaluate(async () => {
    const hook = window.__wirepath!;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const plan = hook.plan()!;
    const face = plan.walls.filter((w) => w.faceIds.length === 2)[0]!.faceIds[0]!;
    hook.gesture.begin();
    for (const d of [100, 200, 300]) {
      hook.gesture.preview({ type: "moveFace", faceId: face, distanceMm: d, preview: true });
      await frame();
    }
    hook.gesture.preview({ type: "moveFace", faceId: face, distanceMm: 300 });
    hook.gesture.end();
    await frame();
    const device = hook.plan()!.devices.find((d) => d.mount === "wall");
    if (device === undefined || device.mount === "ceiling") return;
    hook.gesture.begin();
    for (const k of [1, 2, 3]) {
      hook.gesture.preview({
        type: "updateDevice",
        deviceId: device.id,
        changes: { offsetMm: device.offsetMm + k * 50 },
      });
      await frame();
    }
    hook.gesture.end();
  });
}

for (const house of ["sample", "fp03"] as const satisfies readonly House[]) {
  test(`${house}: after drags, the reused 3D scene draws the same as one built from nothing`, async ({
    page,
  }, testInfo) => {
    await openHouse(page, house);
    await page.waitForTimeout(1000); // the camera's first pose settles
    const before = await page.evaluate(() => window.__wirepath!.view3d()!.builds().length);
    await dragAFaceAndADevice(page);
    const builds = await page.evaluate((n) => window.__wirepath!.view3d()!.builds().slice(n), before);
    expect(builds.length).toBeGreaterThan(4);
    // Each preview took over most of the scene.
    expect(builds.every((b) => b.reused > b.built)).toBe(true);
    await page.waitForTimeout(500);
    const reused = await canvas(page).screenshot({ path: testInfo.outputPath("reused.png") });

    await page.keyboard.press("Alt+Digit3");
    await expect(page.getByTestId("panel-3d")).toBeHidden();
    await page.keyboard.press("Alt+Digit3");
    await expect(canvas(page)).toBeVisible();
    await page.waitForFunction(() => window.__wirepath?.view3d() != null);
    await page.waitForTimeout(500);
    const fresh = await canvas(page).screenshot({ path: testInfo.outputPath("fresh.png") });
    expect(reused.equals(fresh)).toBe(true);
  });
}
