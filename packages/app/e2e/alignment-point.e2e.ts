import { expect, test, type Page } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

/** The screen point of an image pixel of the active Level's image. */
const screenOf = (page: Page, levelId: string, px: { x: number; y: number }) =>
  page.evaluate(
    ({ levelId, px }) => {
      const svg = document.querySelector('svg[role="img"][aria-label$=" plan"]')!;
      const m = /matrix\(([^)]+)\)/
        .exec(svg.querySelector(":scope > g")!.getAttribute("transform")!)![1]!
        .split(/[ ,]+/)
        .map(Number);
      const box = svg.getBoundingClientRect();
      const u = window.__wirepath!.plan()!.underlays.find((u) => u.levelId === levelId)!;
      const c = u.calibration;
      const mmPerPx = c.realLengthMm / Math.hypot(c.pointB.x - c.pointA.x, c.pointB.y - c.pointA.y);
      const mm = { x: u.offset.x + px.x * mmPerPx, y: u.offset.y + px.y * mmPerPx };
      return { x: box.left + mm.x * m[0]! + m[4]!, y: box.top + mm.y * m[3]! + m[5]! };
    },
    { levelId, px },
  );

async function setPoint(page: Page, levelId: string, px: { x: number; y: number }) {
  await page.getByRole("button", { name: "Set alignment point" }).click();
  const s = await screenOf(page, levelId, px);
  await page.mouse.move(s.x, s.y, { steps: 3 });
  await expect(page.locator("[data-loupe]")).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
}

test("sets Alignment points on two Levels' images and aligns; the image moves, the faces stay", async ({
  page,
}) => {
  await newSampleProject(page);
  // A second Level with a copy of the first image, shifted: the hook stands in for loading a file.
  const upper = await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const ground = plan.underlays[0]!;
    window.__wirepath!.edit({
      type: "addLevel",
      level: { name: "Upstairs", elevationMm: 2800, ceilingHeightMm: 2700 },
    } as never);
    const levelId = window.__wirepath!.plan()!.levels.find((l) => l.name === "Upstairs")!.id;
    window.__wirepath!.edit({
      type: "setUnderlay",
      underlay: {
        ...ground,
        levelId,
        offset: { x: ground.offset.x + 900, y: ground.offset.y - 400 },
      },
    });
    return levelId;
  });

  const ground = (await page.evaluate(() => window.__wirepath!.plan()!)).levels.reduce((a, b) =>
    a.elevationMm <= b.elevationMm ? a : b,
  );
  await setPoint(page, ground.id, { x: 200, y: 200 });
  expect(
    await page.evaluate(
      (id) => window.__wirepath!.plan()!.underlays.find((u) => u.levelId === id)!.alignmentPoint,
      ground.id,
    ),
  ).toEqual({ x: 200, y: 200 });
  await expect(page.locator("[data-alignment-marker]")).toBeVisible();

  await page.getByRole("button", { name: "Ground floor Level" }).click();
  await page
    .getByRole("menuitem", { name: /Upstairs/ })
    .first()
    .click();
  await expect(page.getByRole("button", { name: "Align to ground Level" })).toBeDisabled();
  await setPoint(page, upper, { x: 250, y: 260 });
  await expect(page.getByRole("button", { name: "Align to ground Level" })).toBeEnabled();

  const before = await page.evaluate(() => window.__wirepath!.plan()!);
  await page.getByRole("button", { name: "Align to ground Level" }).click();
  const after = await page.evaluate(() => window.__wirepath!.plan()!);

  const offset = (p: typeof before, id: string) => p.underlays.find((u) => u.levelId === id)!.offset;
  expect(offset(after, upper)).not.toEqual(offset(before, upper));
  expect(after.wallFaces).toEqual(before.wallFaces);
  expect(after.spaces).toEqual(before.spaces);
});
