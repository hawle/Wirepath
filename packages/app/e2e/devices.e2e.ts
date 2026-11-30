import { expect, test, type Page } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

const devices = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!.devices);

test("place a socket on an inner face and a light on the ceiling, refuse the rest, then undo", async ({
  page,
}) => {
  await newSampleProject(page);
  // Start from a house without devices, so every one below is the one just made.
  await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    window.__wirepath!.edit({ type: "deleteDevices", deviceIds: plan.devices.map((d) => d.id) });
  });
  expect(await devices(page)).toEqual([]);

  // A room to work in, and one of its inner faces: the nearest face to a point just inside its edge.
  const room = await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const space = plan.spaces.find((s) => s.kind === "room" && s.name === "Bedroom 1")!;
    return { id: space.id };
  });
  const box = (await page.locator(`[data-room="${room.id}"]`).boundingBox())!;
  const inside = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  // E arms the tool and the inspector lists the catalog, grouped by kind.
  await page.keyboard.press("e");
  await expect(page.getByRole("group", { name: "Sockets" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Lights" })).toBeVisible();

  // A wall-only type in the middle of a room is refused with a hint, and changes nothing.
  await page.mouse.move(inside.x, inside.y);
  await page.mouse.down();
  await page.mouse.up();
  expect(await devices(page)).toEqual([]);
  await expect(page.getByRole("status")).toContainText("goes on a wall");

  // A ceiling light in the room sits at the ceiling: a plan position, no height.
  await page.getByRole("button", { name: /^Ceiling light/ }).click();
  await page.mouse.move(inside.x - 30, inside.y - 20);
  await page.mouse.down();
  await page.mouse.up();
  expect(await devices(page)).toMatchObject([{ type: "light-ceiling", mount: "ceiling" }]);

  // A socket near an inner face hangs on it at the catalog height of 300 mm.
  await page.getByRole("button", { name: /^Socket/ }).click();
  const face = await page.evaluate((spaceId) => {
    const plan = window.__wirepath!.plan()!;
    const space = plan.spaces.find((s) => s.id === spaceId)!;
    if (space.kind === "outdoor") return null;
    const [a, b] = [space.polygon.outline[0]!, space.polygon.outline[1]!];
    return { a, b };
  }, room.id);
  expect(face).not.toBeNull();
  // The first outline edge, in screen pixels: its midpoint, nudged a little into the room.
  const toScreen = async (p: { x: number; y: number }) =>
    page.evaluate(
      ({ p, box }) => {
        const plan = window.__wirepath!.plan()!;
        const spaces = plan.spaces.find((s) => s.kind === "room" && s.name === "Bedroom 1")!;
        if (spaces.kind === "outdoor") return null;
        const xs = spaces.polygon.outline.map((q) => q.x);
        const ys = spaces.polygon.outline.map((q) => q.y);
        const scale = box.width / (Math.max(...xs) - Math.min(...xs));
        return { x: box.x + (p.x - Math.min(...xs)) * scale, y: box.y + (p.y - Math.min(...ys)) * scale };
      },
      { p, box },
    );
  const a = (await toScreen(face!.a))!;
  const b = (await toScreen(face!.b))!;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const towards = { x: inside.x - mid.x, y: inside.y - mid.y };
  const length = Math.hypot(towards.x, towards.y) || 1;
  await page.mouse.move(mid.x + (towards.x / length) * 3, mid.y + (towards.y / length) * 3);
  await page.mouse.down();
  await page.mouse.up();
  const placed = await devices(page);
  expect(placed).toHaveLength(2);
  expect(placed[1]).toMatchObject({ type: "socket", mount: "wall", heightMm: 300 });

  // Select it, edit its height in the inspector, and Undo takes it back.
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.mouse.click(mid.x + (towards.x / length) * 12, mid.y + (towards.y / length) * 12);
  await page.screenshot({
    path: test.info().outputPath("devices.png"),
    clip: { x: mid.x - 160, y: mid.y - 110, width: 320, height: 220 },
  });
  await page.keyboard.press("ControlOrMeta+z");
  expect(await devices(page)).toHaveLength(1);
});
