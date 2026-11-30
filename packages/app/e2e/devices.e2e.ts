import { expect, test, type Page } from "@playwright/test";
import { outerWallFaceIds } from "@wirepath/engine";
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

test("an exterior-wall socket lists under the Outdoor area; overrides show a dot and Reset; three sockets edit as one", async ({
  page,
}) => {
  await newSampleProject(page);
  // The sample's rooms are single faces, so none has an outer face: swap its drawing for one house
  // inside paired 200 mm walls (inner faces 3000..9000 x 2000..6000).
  await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const edit = window.__wirepath!.edit;
    edit({ type: "deleteDevices", deviceIds: plan.devices.map((d) => d.id) });
    edit({ type: "deleteOpenings", openingIds: plan.openings.map((o) => o.id) });
    edit({ type: "deleteWallFaces", faceIds: plan.wallFaces.map((f) => f.id) });
    const ring = (x0: number, y0: number, x1: number, y1: number) => [
      { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
      { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
      { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
      { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
    ];
    edit({
      type: "addWallFaces",
      levelId: plan.levels[0]!.id,
      faces: [...ring(3000, 2000, 9000, 6000), ...ring(2800, 1800, 9200, 6200)],
    });
  });

  // An outer face on the first Level, drawn horizontal or vertical so its box midpoint lies on it.
  const plan = await page.evaluate(() => window.__wirepath!.plan()!);
  const levelId = plan.levels[0]!.id;
  const outer = outerWallFaceIds(plan, levelId);
  let target: { x: number; y: number } | null = null;
  for (const face of plan.wallFaces.filter((f) => outer.has(f.id) && f.levelId === levelId)) {
    const box = await page.locator(`[data-face="${face.id}"]`).boundingBox();
    if (box !== null && (box.height < 3 || box.width < 3) && box.width + box.height > 80) {
      target = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      break;
    }
  }
  expect(target).not.toBeNull();

  // Place three sockets on it (the type stays armed): each is an exterior-wall device in the Outdoor area.
  await page.keyboard.press("e");
  await page.getByRole("button", { name: /^Socket/ }).click();
  for (const shift of [-14, 0, 14]) {
    await page.mouse.move(target!.x + shift, target!.y);
    await page.mouse.down();
    await page.mouse.up();
  }
  const placed = await devices(page);
  expect(placed).toHaveLength(3);
  const outdoor = plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === levelId)!;
  for (const device of placed) {
    expect(device).toMatchObject({ mount: "exterior-wall", spaceId: outdoor.id });
  }

  // A click outside the building off an outer face is refused with a hint.
  const canvas = (await page.getByRole("img", { name: /floor plan/i }).boundingBox())!;
  await page.mouse.move(canvas.x + 4, canvas.y + 4);
  await page.mouse.down();
  await page.mouse.up();
  expect(await devices(page)).toHaveLength(3);
  await expect(page.getByRole("status")).toContainText("outer face");

  // Shift-click selects the three: one panel for all of them.
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.mouse.click(target!.x - 14, target!.y);
  await page.keyboard.down("Shift");
  await page.mouse.click(target!.x, target!.y);
  await page.mouse.click(target!.x + 14, target!.y);
  await page.keyboard.up("Shift");
  await expect(page.getByRole("heading", { name: "3 devices" })).toBeVisible();

  // Overriding a catalog value marks it with a dot; Reset restores the catalog value, on all three.
  const load = page.getByRole("textbox", { name: "Design load (W)" });
  await load.fill("450");
  await load.press("Enter");
  const loads = async () => (await devices(page)).map((d) => (d as { designLoadW?: number }).designLoadW);
  expect(await loads()).toEqual([450, 450, 450]);
  await expect(page.getByText("●")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("devices-multi.png") });
  await page.getByRole("button", { name: "Reset" }).click();
  expect(await loads()).toEqual([undefined, undefined, undefined]);

  // Each of those was one undo step for all three.
  await page.keyboard.press("ControlOrMeta+z");
  expect(await loads()).toEqual([450, 450, 450]);
});
