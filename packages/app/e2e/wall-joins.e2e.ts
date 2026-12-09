import { expect, test, type Page } from "@playwright/test";
import { derive, inBuilding, type Plan } from "@wirepath/engine";
import { openInspector, openStartScreen } from "./helpers.ts";

/*
 * Wall pairs drawn as separate strokes close their joints (#249): a rectangle of four 300 mm
 * Walls, one stroke each, gets closed outer corners, so an Attic area over the whole house is
 * inside the building. A corner left open (drawn before the fix) closes when its loose end is
 * dragged at the other Wall with the Select tool.
 */

type Pt = { x: number; y: number };

test.use({ viewport: { width: 1600, height: 1000 } });

async function emptyProject(page: Page) {
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty" }).click();
  await openInspector(page);
}

/** The screen point of a plan point, in mm. */
async function screenOf(page: Page, mm: Pt): Promise<Pt> {
  const box = (await page.getByRole("img", { name: /floor plan/i }).boundingBox())!;
  const m = await page.evaluate(() => {
    const g = document.querySelector('svg[role="img"] > g')!;
    return /matrix\(([^)]+)\)/.exec(g.getAttribute("transform")!)![1]!.split(/[ ,]+/).map(Number);
  });
  return { x: box.x + mm.x * m[0]! + m[4]!, y: box.y + mm.y * m[3]! + m[5]! };
}

const planOf = async (page: Page) => (await page.evaluate(() => window.__wirepath!.plan()!)) as Plan;
const faceList = (plan: Plan) => plan.wallFaces.map((f) => `${f.a.x},${f.a.y} ${f.b.x},${f.b.y}`).sort();

test("a rectangle of four separate Wall pairs closes its corners", async ({ page }) => {
  await emptyProject(page);
  await page.getByRole("button", { name: "Wall face", exact: true }).click();
  await expect(page.getByRole("button", { name: "Wall pair" })).toHaveAttribute("aria-pressed", "true");

  // Inner faces clockwise, each stroke starting where the last one ended; partners 300 mm outside.
  const walls = [
    { a: { x: 0, y: 0 }, b: { x: 0, y: 3000 }, out: { x: -1, y: 0 } },
    { a: { x: 0, y: 3000 }, b: { x: 3000, y: 3000 }, out: { x: 0, y: 1 } },
    { a: { x: 3000, y: 3000 }, b: { x: 3000, y: 0 }, out: { x: 1, y: 0 } },
    { a: { x: 3000, y: 0 }, b: { x: 0, y: 0 }, out: { x: 0, y: -1 } },
  ];
  for (const w of walls) {
    for (const p of [w.a, w.b]) {
      const at = await screenOf(page, p);
      await page.mouse.click(at.x, at.y);
    }
    const mid = { x: (w.a.x + w.b.x) / 2 + w.out.x * 600, y: (w.a.y + w.b.y) / 2 + w.out.y * 600 };
    const side = await screenOf(page, mid);
    await page.mouse.move(side.x, side.y);
    await page.keyboard.type("300mm");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
  }

  const plan = await planOf(page);
  expect(faceList(plan)).toEqual(
    [
      "0,0 0,3000",
      "-300,-300 -300,3300",
      "0,3000 3000,3000",
      "-300,3300 3300,3300",
      "3000,3000 3000,0",
      "3300,3300 3300,-300",
      "3000,0 0,0",
      "3300,-300 -300,-300",
    ].sort(),
  );
  const levelId = plan.levels[0]!.id;
  for (const corner of [
    { x: -150, y: -150 },
    { x: 3150, y: -150 },
    { x: 3150, y: 3150 },
    { x: -150, y: 3150 },
  ]) {
    expect(inBuilding(plan, levelId, corner)).toBe(true);
  }

  // A room inside and an Attic area over the whole house, out to its outer faces.
  await page.evaluate((levelId) => {
    const hook = window.__wirepath!;
    hook.edit({ type: "addRoom", levelId, point: { x: 1500, y: 1500 }, name: "Room" });
    hook.edit({
      type: "addAtticArea",
      levelId,
      kind: "trunk",
      polygon: [
        { x: -300, y: -300 },
        { x: 3300, y: -300 },
        { x: 3300, y: 3300 },
        { x: -300, y: 3300 },
      ],
    });
  }, levelId);
  const warnings = derive(await planOf(page)).warnings.map((w) => w.message);
  expect(warnings).not.toContain("Attic area outside the building");
  expect(warnings).not.toContain("Unpaired Wall face stretch");
});

test("an open corner closes when its loose end is dragged at the other Wall", async ({ page }) => {
  await emptyProject(page);
  // A corner drawn before the fix: the bottom Wall starts on the left Wall's inner face, the
  // outer corner 300 mm open.
  const levelId = await page.evaluate(() => {
    const hook = window.__wirepath!;
    const levelId = hook.plan()!.levels[0]!.id;
    hook.edit({
      type: "addWallFaces",
      levelId,
      faces: [
        { a: { x: 0, y: 0 }, b: { x: 0, y: 3000 } },
        { a: { x: -300, y: 0 }, b: { x: -300, y: 3000 } },
        { a: { x: 0, y: 3000 }, b: { x: 3000, y: 3000 } },
        { a: { x: 0, y: 3300 }, b: { x: 3000, y: 3300 } },
      ],
    });
    return levelId;
  });
  expect(inBuilding(await planOf(page), levelId, { x: -150, y: 3150 })).toBe(false);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  const from = await screenOf(page, { x: -300, y: 3000 });
  const to = await screenOf(page, { x: -300, y: 3200 });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();

  await expect
    .poll(async () => faceList(await planOf(page)))
    .toEqual(["-300,0 -300,3300", "-300,3300 3000,3300", "0,0 0,3000", "0,3000 3000,3000"].sort());
  expect(inBuilding(await planOf(page), levelId, { x: -150, y: 3150 })).toBe(true);

  // One undo step takes the drag and the join back together.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect
    .poll(async () => faceList(await planOf(page)))
    .toEqual(["-300,0 -300,3000", "0,0 0,3000", "0,3000 3000,3000", "0,3300 3000,3300"].sort());
});
