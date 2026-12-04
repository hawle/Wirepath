import { expect, test } from "@playwright/test";
import { openInspector, openStartScreen } from "./helpers.ts";

test("Room tool: a click inside a closed loop makes a room and leaves the Room type picker focused", async ({
  page,
}) => {
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty" }).click();
  await openInspector(page);
  const canvas = page.getByRole("img", { name: /floor plan/i });
  const box = (await canvas.boundingBox())!;

  // A closed loop of four face lines, 0.5 to 3.5 m, with no room in it yet.
  await page.evaluate(() => {
    const hook = window.__wirepath!;
    const levelId = hook.plan()!.levels[0]!.id;
    const corners = [
      { x: 500, y: 500 },
      { x: 3500, y: 500 },
      { x: 3500, y: 3500 },
      { x: 500, y: 3500 },
    ];
    hook.edit({
      type: "addWallFaces",
      levelId,
      faces: corners.map((a, i) => ({ a, b: corners[(i + 1) % 4]! })),
    });
  });
  await expect.poll(() => page.evaluate(() => window.__wirepath!.plan()!.wallFaces.length)).toBe(4);

  const m = await page.evaluate(() => {
    const g = document.querySelector('svg[role="img"] > g')!;
    return /matrix\(([^)]+)\)/.exec(g.getAttribute("transform")!)![1]!.split(/[ ,]+/).map(Number);
  });
  const x = box.x + 2000 * m[0]! + m[4]!;
  const y = box.y + 2000 * m[3]! + m[5]!;

  await page.keyboard.press("m");
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  await expect
    .poll(() =>
      page.evaluate(() => window.__wirepath!.plan()!.spaces.filter((s) => s.kind === "room").length),
    )
    .toBe(1);
  await expect(page.getByRole("combobox", { name: "Room type" })).toBeFocused();
});
