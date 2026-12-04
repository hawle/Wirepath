import { expect, test } from "@playwright/test";
import { newSampleProject, showLayout, viewControls } from "./helpers.ts";

test("both Levels stand at their elevations with the roof over the top one; Show Levels up to … and Roof", async ({
  page,
}) => {
  await newSampleProject(page, { with3d: true });
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
  // The sample house has one Level: add a first floor with a box of Walls, a flat roof and an Attic area.
  await page.evaluate(() => {
    const hook = window.__wirepath!;
    const ground = hook.plan()!.levels[0]!;
    hook.edit({
      type: "addLevel",
      level: { name: "First floor", elevationMm: ground.elevationMm + 3000, ceilingHeightMm: 2500 },
    });
    const levelId = hook.plan()!.levels.at(-1)!.id;
    const pts = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const faces = (inset: number) => {
      const q = pts.map((p) => ({
        x: p.x === 0 ? inset : 6000 - inset,
        y: p.y === 0 ? inset : 4000 - inset,
      }));
      return q.map((a, i) => ({ a, b: q[(i + 1) % 4]! }));
    };
    hook.edit({ type: "addWallFaces", levelId, faces: faces(0) });
    hook.edit({ type: "addWallFaces", levelId, faces: faces(200) });
    hook.edit({ type: "setRoof", levelId, changes: { kind: "flat" } });
    hook.edit({
      type: "addAtticArea",
      levelId,
      kind: "trunk",
      polygon: [
        { x: 1000, y: 1000 },
        { x: 3000, y: 1000 },
        { x: 3000, y: 2000 },
        { x: 1000, y: 2000 },
      ],
    });
  });
  const read = () =>
    page.evaluate(() => {
      const plan = window.__wirepath!.plan()!;
      const objects = window.__wirepath!.view3d()!.objects();
      const levels = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
      const top = levels[levels.length - 1]!;
      return {
        levelCount: levels.length,
        bottomId: levels[0]!.id,
        topId: top.id,
        topElevation: top.elevationMm / 1000,
        upperSlab: objects.find((o) => o.kind === "slab" && o.id === top.id)!,
        roof: objects.find((o) => o.kind === "roof"),
        areas: objects.filter((o) => o.kind === "attic-area"),
        walls: objects.filter((o) => o.kind === "wall"),
      };
    });
  const before = await read();
  expect(before.levelCount).toBe(2);
  expect(before.upperSlab.max[1]).toBeCloseTo(before.topElevation);
  expect(before.roof).toBeDefined();
  expect(before.roof!.min[1]).toBeGreaterThan(before.topElevation);
  expect(before.areas.length).toBeGreaterThan(0);
  // The plan opens with the roof off; the Attic areas show.
  expect(before.roof!.visible).toBe(false);
  expect(before.areas.every((a) => a.visible)).toBe(true);

  const header = viewControls(page);
  // The Roof switch shows and hides the roof alone.
  await header.getByRole("button", { name: "Roof" }).click();
  let now = await read();
  expect(now.roof!.visible).toBe(true);
  expect(now.areas.every((a) => a.visible)).toBe(true);

  // Show Levels up to the ground Level hides the top Level, its roof and Attic areas.
  await header.getByLabel("Show Levels up to").selectOption(before.bottomId);
  now = await read();
  expect(now.upperSlab.visible).toBe(false);
  expect(now.roof!.visible).toBe(false);
  expect(now.areas.every((a) => !a.visible)).toBe(true);
  expect(now.walls.some((w) => w.levelId === before.bottomId && w.visible)).toBe(true);
  expect(now.walls.filter((w) => w.levelId === before.topId).every((w) => !w.visible)).toBe(true);

  // The drawer stays with only 3D.
  await showLayout(page, "3D");
  await expect(page.getByTestId("panel-2d")).toBeHidden();
  await expect(header.getByLabel("Show Levels up to")).toHaveValue(before.bottomId);
  await expect(header.getByRole("button", { name: "Roof" })).toBeVisible();
});
