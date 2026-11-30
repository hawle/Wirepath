import { expect, test, type Page } from "@playwright/test";
import { openStartScreen } from "./helpers.ts";

const roomNames = (page: Page) =>
  page.evaluate(() =>
    window
      .__wirepath!.plan()!
      .spaces.filter((s) => s.kind === "room")
      .map((s) => s.name),
  );

test("Room divider: drawn across a room it splits it; deleting it asks before the rooms merge", async ({
  page,
}) => {
  await openStartScreen(page);
  await page.getByRole("button", { name: "Empty" }).click();
  const canvas = page.getByRole("img", { name: /floor plan/i });
  const box = (await canvas.boundingBox())!;

  // A 6 x 4 m room with the Rectangle room tool.
  await page.keyboard.press("r");
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3 + 40, box.y + box.height * 0.3 + 30, { steps: 4 });
  await page.keyboard.type("6m");
  await page.keyboard.press("Tab");
  await page.keyboard.type("4m");
  await page.keyboard.press("Enter");
  await page.mouse.up();
  await expect.poll(() => roomNames(page)).toHaveLength(1);

  // Plan mm to screen pixels, from the plan group's transform and the room's corners.
  const { matrix, minX, minY } = await page.evaluate(() => {
    const g = document.querySelector('svg[role="img"] > g')!;
    const m = /matrix\(([^)]+)\)/.exec(g.getAttribute("transform")!)![1]!.split(/[ ,]+/).map(Number);
    const faces = window.__wirepath!.plan()!.wallFaces;
    return {
      matrix: m,
      minX: Math.min(...faces.flatMap((f) => [f.a.x, f.b.x])),
      minY: Math.min(...faces.flatMap((f) => [f.a.y, f.b.y])),
    };
  });
  const at = (x: number, y: number) => ({
    x: box.x + (minX + x) * matrix[0]! + matrix[4]!,
    y: box.y + (minY + y) * matrix[3]! + matrix[5]!,
  });
  const click = async (x: number, y: number) => {
    const p = at(x, y);
    await page.mouse.move(p.x, p.y);
    await page.mouse.click(p.x, p.y);
  };

  // D: from the top face down, a corner, then onto the right face.
  await page.getByRole("button", { name: "Room divider", exact: true }).click();
  await click(2500, 0);
  await click(2500, 2500);
  await click(6000, 2500);
  await expect.poll(() => roomNames(page)).toEqual(["Other", "Other 2"]);
  await expect(page.getByRole("combobox", { name: "Room type" })).toBeFocused();
  await page.screenshot({ path: test.info().outputPath("split.png") });

  // Select the divider and delete it: the merge dialog, then Cancel keeps both rooms.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await click(2500, 1200);
  await page.keyboard.press("Delete");
  const dialog = page.getByRole("alertdialog", { name: "Merge Other and Other 2?" });
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("merge-dialog.png") });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(await roomNames(page)).toEqual(["Other", "Other 2"]);

  // Merge keeps the larger room, as one undo step.
  await page.keyboard.press("Delete");
  await dialog.getByRole("button", { name: "Merge" }).click();
  await expect.poll(() => roomNames(page)).toEqual(["Other"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => roomNames(page)).toEqual(["Other", "Other 2"]);
});
