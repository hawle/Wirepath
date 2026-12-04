import { expect, test } from "@playwright/test";
import { openStartScreen, openInspector } from "./helpers.ts";

test("Rectangle room: drag, type 4m Tab 3m Enter makes a 4000 x 3000 room and focuses the Room type", async ({
  page,
}) => {
  // An empty project: the sample's rooms cover the canvas, and a rectangle may not overlap one.
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);
  const before = await page.evaluate(() => ({
    faces: window.__wirepath!.plan()!.wallFaces.map((f) => f.id),
    rooms: window.__wirepath!.plan()!.spaces.filter((s) => s.kind === "room").length,
  }));

  // A project opens on its lowest Level (its only one) in Floor mode, where R is a tool key.
  await expect(
    page.getByRole("group", { name: "Floor or attic" }).getByRole("button", { name: "Floor", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("r");
  await expect(page.getByRole("button", { name: "Rectangle room" })).toHaveAttribute("aria-pressed", "true");
  const box = (await page.getByRole("img", { name: /floor plan/i }).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 + 30, box.y + box.height * 0.5 + 20, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.5 + 60, box.y + box.height * 0.5 + 40, { steps: 4 });
  await page.keyboard.type("4m");
  await page.keyboard.press("Tab");
  await page.keyboard.type("3m");
  await page.keyboard.press("Enter");
  await page.mouse.up();

  const made = await page.evaluate((known) => {
    const plan = window.__wirepath!.plan()!;
    const faces = plan.wallFaces.filter((f) => !known.faces.includes(f.id));
    const xs = faces.flatMap((f) => [f.a.x, f.b.x]);
    const ys = faces.flatMap((f) => [f.a.y, f.b.y]);
    return {
      faces: faces.length,
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
      rooms: plan.spaces.filter((s) => s.kind === "room").length - known.rooms,
    };
  }, before);
  expect(made).toEqual({ faces: 4, width: 4000, height: 3000, rooms: 1 });
  await expect(page.getByRole("combobox", { name: "Room type" })).toBeFocused();
});
