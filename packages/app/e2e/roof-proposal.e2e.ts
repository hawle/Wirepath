import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import type { Plan } from "@wirepath/engine";
import { openInspector, openStartScreen, openZip, showLayout } from "./helpers.ts";

/*
 * The roof proposed from the walls (#312): a top Level with outer Wall faces has a 35° gable roof
 * without Add roof, its Eave faces on the building's long sides. They follow wall edits until the
 * user picks or unpicks one (Locked, closed padlock); unlocking hands them back to the Proposal.
 */

type Pt = { x: number; y: number };

test.use({ viewport: { width: 1600, height: 1000 } });
// Software WebGL is slow to open a house.
test.describe.configure({ timeout: 120_000 });

const planOf = async (page: Page) => (await page.evaluate(() => window.__wirepath!.plan()!)) as Plan;

/** The screen point of a plan point, in mm. */
async function screenOf(page: Page, mm: Pt): Promise<Pt> {
  const box = (await page.getByRole("img", { name: /floor plan/i }).boundingBox())!;
  const m = await page.evaluate(() => {
    const g = document.querySelector('svg[role="img"] > g')!;
    return /matrix\(([^)]+)\)/.exec(g.getAttribute("transform")!)![1]!.split(/[ ,]+/).map(Number);
  });
  return { x: box.x + mm.x * m[0]! + m[4]!, y: box.y + mm.y * m[3]! + m[5]! };
}

/** The Wall faces the plan draws as Eave faces (Attic mode), as "x,y x,y" lines, sorted. */
async function drawnEaves(page: Page): Promise<string[]> {
  const ids = await page
    .locator('line[data-face][data-eave="true"]')
    .evaluateAll((lines) => lines.map((l) => l.getAttribute("data-face")!));
  const plan = await planOf(page);
  return ids.map((id) => {
    const f = plan.wallFaces.find((x) => x.id === id)!;
    return `${f.a.x},${f.a.y} ${f.b.x},${f.b.y}`;
  });
}

/** An outer face's line, either way round. */
const either = (a: Pt, b: Pt) => [`${a.x},${a.y} ${b.x},${b.y}`, `${b.x},${b.y} ${a.x},${a.y}`];
const sameLines = (shown: string[], ...lines: [Pt, Pt][]) => {
  expect(shown).toHaveLength(lines.length);
  for (const [a, b] of lines) expect(either(a, b).some((l) => shown.includes(l))).toBe(true);
};

/** The 3D roof's height above the attic cable plane, in m. */
async function ridgeAbovePlane(page: Page): Promise<number> {
  await page.waitForFunction(() =>
    window.__wirepath
      ?.view3d()
      ?.objects()
      .some((o) => o.kind === "roof"),
  );
  return page.evaluate(() => {
    const level = window.__wirepath!.plan()!.levels[0]!;
    const roof = window
      .__wirepath!.view3d()!
      .objects()
      .find((o) => o.kind === "roof")!;
    return roof.max[1] - (level.elevationMm + level.atticCablePlaneMm) / 1000;
  });
}

/** Stretch the house southwards by `mm`: move its south inner and outer faces straight across. */
async function stretchSouth(page: Page, mm: number, southOf: number) {
  await page.evaluate(
    ({ mm, southOf }) => {
      const hook = window.__wirepath!;
      const south = hook.plan()!.wallFaces.filter((f) => f.a.y === f.b.y && f.a.y >= southOf);
      // moveFace moves along the face's normal (-dy, dx): southwards for a face running east.
      hook.edit({
        type: "batch",
        edits: south.map((f) => ({
          type: "moveFace",
          faceId: f.id,
          distanceMm: mm * Math.sign(f.b.x - f.a.x),
        })),
      });
    },
    { mm, southOf },
  );
}

test("a newly drawn house gets a roof proposed from its walls; picking an Eave face locks them", async ({
  page,
}) => {
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty" }).click();
  await openInspector(page);

  // A 6 m by 3 m house of 300 mm Wall pairs around the origin (inner faces clockwise, partners
  // outside): its outer faces run from -3300 to 3300 east-west and -1800 to 1800 north-south.
  await page.getByRole("button", { name: "Wall face", exact: true }).click();
  await expect(page.getByRole("button", { name: "Wall pair" })).toHaveAttribute("aria-pressed", "true");
  const walls = [
    { a: { x: -3000, y: -1500 }, b: { x: -3000, y: 1500 }, out: { x: -1, y: 0 } },
    { a: { x: -3000, y: 1500 }, b: { x: 3000, y: 1500 }, out: { x: 0, y: 1 } },
    { a: { x: 3000, y: 1500 }, b: { x: 3000, y: -1500 }, out: { x: 1, y: 0 } },
    { a: { x: 3000, y: -1500 }, b: { x: -3000, y: -1500 }, out: { x: 0, y: -1 } },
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
  const north: [Pt, Pt] = [
    { x: -3300, y: -1800 },
    { x: 3300, y: -1800 },
  ];
  const south: [Pt, Pt] = [
    { x: -3300, y: 1800 },
    { x: 3300, y: 1800 },
  ];
  expect((await planOf(page)).wallFaces).toHaveLength(8);
  // Nothing about the roof is saved: it is all proposed.
  expect((await planOf(page)).levels[0]!.roof).toBeUndefined();

  // 3D shows the gable at once: eaves on the long sides, so the ridge stands 1.8 m from each, at
  // 300 mm + tan 35° × 1.8 m = 1.56 m above the cable plane (eaves on the short sides: 2.61 m).
  await showLayout(page, "Both");
  expect(await ridgeAbovePlane(page)).toBeCloseTo(1.56, 1);

  // Attic mode: the Roof and attic group shows the gable and its two proposed Eave faces.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.keyboard.press("PageUp");
  const roof = page.getByRole("group", { name: "Roof and attic" });
  await expect(roof).toHaveAttribute("open", "");
  await expect(roof.getByRole("button", { name: "Add roof" })).toHaveCount(0);
  await expect(roof.getByRole("combobox", { name: "Roof" })).toHaveValue("gable");
  await expect(roof.getByText("2 proposed")).toBeVisible();
  await expect(roof.getByRole("button", { name: "Lock the Eave faces" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  sameLines(await drawnEaves(page), north, south);

  // Stretched to 9 m north-south, the long sides are the east and west ones: the Proposal follows.
  await stretchSouth(page, 6000, 1500);
  await page.keyboard.press("0");
  const east: [Pt, Pt] = [
    { x: 3300, y: -1800 },
    { x: 3300, y: 7800 },
  ];
  const west: [Pt, Pt] = [
    { x: -3300, y: -1800 },
    { x: -3300, y: 7800 },
  ];
  await expect.poll(() => drawnEaves(page).then((l) => l.length)).toBe(2);
  sameLines(await drawnEaves(page), east, west);

  // Pick the north face as well (a gable end now): the Eave faces are Locked.
  await roof.getByRole("button", { name: "Pick" }).click();
  const at = await screenOf(page, { x: 0, y: -1800 });
  await page.mouse.click(at.x, at.y);
  await expect(roof.getByText("3 marked")).toBeVisible();
  await expect(roof.getByRole("button", { name: "Unlock the Eave faces" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const locked = (await planOf(page)).levels[0]!.roof!.eaveWallFaceIds!;
  expect(locked).toHaveLength(3);

  // Back to 6 m by 3 m: Locked Eave faces stay as the user left them.
  await stretchSouth(page, -6000, 7500);
  await expect.poll(async () => (await planOf(page)).wallFaces.some((f) => f.a.y === 7800)).toBe(false);
  expect((await planOf(page)).levels[0]!.roof!.eaveWallFaceIds).toEqual(locked);
  await expect(roof.getByText("3 marked")).toBeVisible();

  // Unlock: the Proposal again, the north and south sides.
  await roof.getByRole("button", { name: "Unlock the Eave faces" }).click();
  await expect(roof.getByText("2 proposed")).toBeVisible();
  expect((await planOf(page)).levels[0]!.roof!.eaveWallFaceIds).toBeUndefined();
  sameLines(await drawnEaves(page), north, south);

  // A flat roof still works, and needs no Eave faces.
  await roof.getByRole("combobox", { name: "Roof" }).selectOption("flat");
  await expect(roof.getByText(/proposed|marked/)).toHaveCount(0);
  expect((await planOf(page)).levels[0]!.roof).toEqual({ kind: "flat", pitchDegrees: 35, kneeWallMm: 300 });
});

test("NBY, with no roof saved, opens with a gable roof whose Eave faces run along its long sides", async ({
  page,
}) => {
  const text = readFileSync(new URL("./fixtures/houses/nby.plan.json", import.meta.url), "utf8");
  expect((JSON.parse(text) as Plan).levels.map((l) => l.roof)).toEqual([undefined]);
  await openStartScreen(page);
  await openZip(page, {
    name: "nby.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        "plan.json": Buffer.from(text),
        "fp-04.png": readFileSync(new URL("../../../docs/fp-04.png", import.meta.url)),
      }),
    ),
  });
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  await showLayout(page, "Both");
  // A roof in 3D, over the attic cable plane.
  expect(await ridgeAbovePlane(page)).toBeGreaterThan(1);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.keyboard.press("PageUp");
  const roof = page.getByRole("group", { name: "Roof and attic" });
  await expect(roof.getByRole("combobox", { name: "Roof" })).toHaveValue("gable");
  await expect(roof.getByRole("textbox", { name: "Pitch" })).toHaveValue("35°");
  await expect(roof.getByRole("button", { name: "Lock the Eave faces" })).toBeVisible();
  // NBY runs east-west (18.8 m by 10.2 m): every proposed Eave face runs east-west, the
  // northernmost and southernmost outer faces among them.
  const shown = await drawnEaves(page);
  await expect(roof.getByText(`${shown.length} proposed`)).toBeVisible();
  const ys = shown.map((l) => l.split(/[ ,]/).map(Number));
  for (const [, ay, , by] of ys) expect(ay).toBe(by);
  const plan = await planOf(page);
  const levelYs = plan.wallFaces.flatMap((f) => [f.a.y, f.b.y]);
  expect(Math.min(...ys.map((l) => l[1]!))).toBe(Math.min(...levelYs));
  expect(Math.max(...ys.map((l) => l[1]!))).toBe(Math.max(...levelYs));
});
