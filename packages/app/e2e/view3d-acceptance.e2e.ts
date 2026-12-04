import { expect, test, type Page } from "@playwright/test";
import { HOUSE_NAMES, openHouse, viewControls } from "./helpers.ts";

/*
 * The Milestone 3 acceptance test (PRD #129): the 3D view on the four traced houses. Each house
 * opens in the Workbench with its scene up; the scene is read through the test hook
 * (`window.__wirepath.view3d()`), a device is clicked at its projected position, and edits made
 * in 2D are followed by 3D. The houses are opened from plans dumped from their trace specs
 * (e2e/fixtures/houses), so the long traces do not run again.
 *
 * Perf numbers (60 fps target) are measured by view3d-performance.e2e.ts (PERF=1), not here.
 */

test.use({ viewport: { width: 1600, height: 1000 } });
// Software WebGL with several workers at once is slow to open a house.
test.describe.configure({ timeout: 120_000 });

/** Objects of the scene by kind, in metres (y up), next to the Plan's own numbers. */
async function readScene(page: Page) {
  return page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const objects = window.__wirepath!.view3d()!.objects();
    const levels = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
    return {
      levels: levels.map((l) => ({
        id: l.id,
        elevation: l.elevationMm / 1000,
        slab: objects.find((o) => o.kind === "slab" && o.id === l.id) ?? null,
        walls: objects.filter((o) => o.kind === "wall" && o.levelId === l.id),
        hasRoof: l.roof !== undefined,
        roof: objects.find((o) => o.kind === "roof" && o.id === l.id) ?? null,
      })),
      wallsInPlan: plan.walls.filter((w) => w.faceIds.length === 2).length,
      walls: objects.filter((o) => o.kind === "wall"),
      openings: objects.filter((o) => o.kind === "opening").map((o) => o.id),
      openingsInPlan: plan.openings.map((o) => o.id),
      glass: objects.filter((o) => o.kind === "glass").length,
      windows: plan.openings.filter((o) => o.kind === "window").length,
      devices: plan.devices.map((d) => {
        const level = plan.levels.find(
          (l) =>
            l.id ===
            (d.mount === "ceiling"
              ? plan.spaces.find((s) => s.id === d.spaceId)?.levelId
              : plan.wallFaces.find((f) => f.id === d.wallFaceId)?.levelId),
        )!;
        const o = objects.find((x) => x.kind === "device" && x.id === d.id);
        return {
          id: d.id,
          mount: d.mount,
          expectY: (level.elevationMm + (d.mount === "ceiling" ? level.ceilingHeightMm : d.heightMm)) / 1000,
          y: o === undefined ? null : (o.min[1] + o.max[1]) / 2,
          top: o?.max[1] ?? null,
        };
      }),
      areas: objects.filter((o) => o.kind === "attic-area").map((o) => o.id),
      areasInPlan: plan.atticAreas.map((a) => a.id),
    };
  });
}

for (const house of HOUSE_NAMES) {
  test.describe(house, () => {
    test("3D shows every Level at its elevation, the Openings cut in, devices at their heights, the roof and Attic areas", async ({
      page,
    }, testInfo) => {
      await openHouse(page, house);
      const s = await readScene(page);

      // Levels: each slab's top is its Level's elevation, its Walls stand on it.
      expect(s.levels.length).toBeGreaterThan(0);
      for (const level of s.levels) {
        expect(level.slab, `slab of ${level.id}`).not.toBeNull();
        expect(level.slab!.max[1]).toBeCloseTo(level.elevation, 2);
        expect(level.walls.length).toBeGreaterThan(0);
        for (const w of level.walls) expect(w.min[1]).toBeGreaterThanOrEqual(level.elevation - 0.25);
      }
      if (s.levels.length === 2) {
        expect(s.levels[1]!.elevation).toBeGreaterThan(s.levels[0]!.elevation);
        expect(s.levels[1]!.slab!.max[1]).toBeGreaterThan(s.levels[0]!.slab!.max[1]);
      }
      expect(s.walls.length).toBe(s.wallsInPlan);

      // Openings are cut into the Walls: one Opening box each, one glass pane per window.
      expect([...s.openings].sort()).toEqual([...s.openingsInPlan].sort());
      expect(s.glass).toBe(s.windows);

      // Devices at their heights (wall devices at the Level's elevation + their height).
      expect(s.devices.length).toBeGreaterThan(0);
      for (const d of s.devices) {
        expect(d.y, `device ${d.id} is in the scene`).not.toBeNull();
        if (d.mount === "ceiling") expect(d.top!).toBeLessThanOrEqual(d.expectY + 0.01);
        else expect(d.y!).toBeCloseTo(d.expectY, 2);
      }

      // The roof sits above the top Level; the Attic areas are all there.
      const topLevel = s.levels.at(-1)!;
      expect(topLevel.hasRoof).toBe(true);
      expect(topLevel.roof, "roof of the top Level").not.toBeNull();
      expect(topLevel.roof!.min[1]).toBeGreaterThan(topLevel.elevation + 1);
      expect(topLevel.roof!.max[1]).toBeGreaterThan(topLevel.roof!.min[1]);
      expect([...s.areas].sort()).toEqual([...s.areasInPlan].sort());
      expect(s.areas.length).toBeGreaterThan(0);

      // A picture of the scene, for a look by eye (not compared: GPUs differ).
      const image = await page.getByTestId("panel-3d").screenshot();
      await testInfo.attach(`${house}-3d`, { body: image, contentType: "image/png" });
    });

    test("clicking a device in 3D selects it in the inspector", async ({ page }) => {
      await openHouse(page, house);
      // Let the opening camera move settle, then try devices that project on screen.
      await page.waitForTimeout(800);
      const candidates = await page.evaluate(() => {
        const api = window.__wirepath!.view3d()!;
        const box = document
          .querySelector<HTMLElement>("[data-testid=panel-3d] canvas")!
          .getBoundingClientRect();
        const out: { id: string; x: number; y: number }[] = [];
        for (const o of api.objects()) {
          if (o.kind !== "device" || !o.visible) continue;
          const at = api.screenPoint(o.name);
          if (at !== null && at.x > box.x && at.x < box.right && at.y > box.y && at.y < box.bottom)
            out.push({ id: o.id, x: at.x, y: at.y });
        }
        return out;
      });
      expect(candidates.length).toBeGreaterThan(0);
      // A device behind a Wall is not the front-most pick, so take the first that is hit.
      let hit: string | null = null;
      for (const c of candidates.slice(0, 12)) {
        await page.mouse.click(c.x, c.y);
        const sel = await page.evaluate(() => window.__wirepath!.selection());
        if (sel.length === 1 && sel[0]!.kind === "device" && sel[0]!.id === c.id) {
          hit = c.id;
          break;
        }
      }
      expect(hit, "some device is selected by a click on its projected position").not.toBeNull();
      await expect(page.getByRole("complementary", { name: "Inspector" })).toContainText(
        /socket|switch|light|board|appliance|outlet/i,
      );
    });

    test("an edit in 2D (a device moved, a Wall face moved) is followed by 3D", async ({ page }) => {
      await openHouse(page, house);

      // Move a wall device along its face.
      const device = await page.evaluate(() => {
        const plan = window.__wirepath!.plan()!;
        const d = plan.devices.flatMap((x) => (x.mount === "wall" ? [x] : []))[0]!;
        const face = plan.wallFaces.find((f) => f.id === d.wallFaceId)!;
        const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
        const offsetMm = d.offsetMm + 300 < length - 200 ? d.offsetMm + 300 : d.offsetMm - 300;
        return { id: d.id, offsetMm };
      });
      const deviceBox = () =>
        page.evaluate((id) => {
          const o = window
            .__wirepath!.view3d()!
            .objects()
            .find((x) => x.kind === "device" && x.id === id)!;
          return [...o.min, ...o.max];
        }, device.id);
      const before = await deviceBox();
      await page.evaluate(
        (d) =>
          window.__wirepath!.edit({
            type: "updateDevice",
            deviceId: d.id,
            changes: { offsetMm: d.offsetMm },
          }),
        device,
      );
      await expect.poll(deviceBox).not.toEqual(before);

      // Move a Wall face: its Wall's box in 3D changes.
      const face = await page.evaluate(() => {
        const plan = window.__wirepath!.plan()!;
        const wall = plan.walls.find((w) => w.faceIds.length === 2)!;
        return { faceId: wall.faceIds[0]!, wallId: wall.id };
      });
      const wallBox = () =>
        page.evaluate((id) => {
          const o = window
            .__wirepath!.view3d()!
            .objects()
            .find((x) => x.kind === "wall" && x.id === id)!;
          return [...o.min, ...o.max].map((n) => +n.toFixed(4));
        }, face.wallId);
      const wallBefore = await wallBox();
      await page.evaluate(
        (f) => window.__wirepath!.edit({ type: "moveFace", faceId: f.faceId, distanceMm: 100 }),
        face,
      );
      await expect.poll(wallBox).not.toEqual(wallBefore);
    });
  });
}

test("fp03 has two Levels: Show Levels up to … and the Roof switch work on the roof and the Attic areas", async ({
  page,
}) => {
  await openHouse(page, "fp03");
  const read = () =>
    page.evaluate(() => {
      const plan = window.__wirepath!.plan()!;
      const objects = window.__wirepath!.view3d()!.objects();
      const levels = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
      const [bottom, top] = [levels[0]!, levels.at(-1)!];
      const of = (kind: string) => objects.filter((o) => o.kind === kind);
      return {
        count: levels.length,
        bottomId: bottom.id,
        topId: top.id,
        roof: of("roof").map((o) => o.visible),
        areas: of("attic-area").map((o) => o.visible),
        atticFloor: of("attic-floor").map((o) => o.visible),
        topSlab: objects.find((o) => o.kind === "slab" && o.id === top.id)!.visible,
        bottomWalls: of("wall")
          .filter((o) => o.levelId === bottom.id)
          .map((o) => o.visible),
        topWalls: of("wall")
          .filter((o) => o.levelId === top.id)
          .map((o) => o.visible),
      };
    });
  const all = await read();
  expect(all.count).toBe(2);
  expect(all.roof.length).toBeGreaterThan(0);
  expect(all.areas.length).toBeGreaterThan(0);
  // The plan opens with the roof off: everything else shows.
  expect(all.roof).not.toContain(true);
  expect([...all.areas, ...all.atticFloor, ...all.topWalls, ...all.bottomWalls]).not.toContain(false);

  const header = viewControls(page);
  const roofSwitch = header.getByRole("button", { name: "Roof" });

  // The Roof switch shows and hides the roof alone: Attic areas and the Levels stay.
  await roofSwitch.click();
  await expect.poll(async () => (await read()).roof).not.toContain(false);
  let s = await read();
  expect(s.areas).not.toContain(false);
  expect(s.topWalls).not.toContain(false);
  await roofSwitch.click();
  await expect.poll(async () => (await read()).roof).not.toContain(true);
  s = await read();
  expect(s.areas).not.toContain(false);
  expect(s.topWalls).not.toContain(false);
  await roofSwitch.click();
  await expect.poll(async () => (await read()).roof).not.toContain(false);

  // Show Levels up to the ground Level hides the First floor, its roof and the Attic areas.
  await header.getByLabel("Show Levels up to").selectOption(all.bottomId);
  await expect.poll(async () => (await read()).topSlab).toBe(false);
  s = await read();
  expect(s.roof).not.toContain(true);
  expect(s.areas).not.toContain(true);
  expect(s.topWalls).not.toContain(true);
  expect(s.bottomWalls).not.toContain(false);

  // Back to All Levels: everything returns.
  await header.getByLabel("Show Levels up to").selectOption({ index: 0 });
  await expect.poll(async () => (await read()).topSlab).toBe(true);
  s = await read();
  expect(s.roof).not.toContain(false);
  expect(s.areas).not.toContain(false);
});

test("sample: dragging a device with the mouse in the 2D plan, 2D and 3D split, moves it in 3D", async ({
  page,
}) => {
  await openHouse(page, "sample");
  await expect(page.getByTestId("panel-2d")).toBeVisible();
  await expect(page.getByTestId("panel-3d")).toBeVisible();
  await page.keyboard.press("v");
  // A wall device on the first Level whose 2D symbol is on screen.
  const target = await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const ground = plan.levels[0]!.id;
    const panel = document.querySelector("[data-testid=panel-2d]")!.getBoundingClientRect();
    for (const d of plan.devices) {
      if (d.mount !== "wall") continue;
      if (plan.wallFaces.find((f) => f.id === d.wallFaceId)?.levelId !== ground) continue;
      const r = document.querySelector(`[data-device="${d.id}"]`)?.getBoundingClientRect();
      if (r === undefined) continue;
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      if (x > panel.x + 20 && x < panel.right - 80 && y > panel.y + 20 && y < panel.bottom - 80)
        return { id: d.id, x, y, offsetMm: d.offsetMm };
    }
    return null;
  });
  expect(target).not.toBeNull();
  const box3d = () =>
    page.evaluate((id) => {
      const o = window
        .__wirepath!.view3d()!
        .objects()
        .find((x) => x.kind === "device" && x.id === id)!;
      return [...o.min, ...o.max].map((n) => +n.toFixed(4));
    }, target!.id);
  const before = await box3d();
  await page.mouse.move(target!.x, target!.y);
  await page.mouse.down();
  await page.mouse.move(target!.x + 25, target!.y + 25, { steps: 6 });
  await page.mouse.move(target!.x + 50, target!.y + 50, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() =>
      page.evaluate((id) => {
        const d = window.__wirepath!.plan()!.devices.find((x) => x.id === id)!;
        return d.mount === "wall" ? d.offsetMm : null;
      }, target!.id),
    )
    .not.toBe(target!.offsetMm);
  await expect.poll(box3d).not.toEqual(before);
});
