import { expect, test, type Page } from "@playwright/test";
import { distanceAlongFace, openingAt } from "@wirepath/engine";
import { newSampleProject } from "./helpers.ts";

type Pt = { x: number; y: number };

const plan = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);
const spots = async (page: Page) =>
  (await plan(page)).devices.map((d) =>
    d.mount === "ceiling" ? [d.type] : [d.type, d.offsetMm, d.heightMm],
  );

/** Whether `p` lies on the segment from `a` to `b` (to a millimetre). */
const onSegment = (p: Pt, a: Pt, b: Pt) => {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const cross = Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / length;
  const along = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length;
  return cross <= 1 && along >= -1 && along <= length + 1;
};

/**
 * The sample house without its devices (but its main board with `keepBoard`, so new devices are
 * wired and routed), the Device tool armed, and a way to point at the longest outline edge of
 * Bedroom 1 with no Opening on it (inner Wall faces): `at(t, px)` is the screen point `t` of the
 * way along it, `px` pixels from it into the room; `other(t, px)` the same on the next longest.
 */
async function bedroomFace(page: Page, { keepBoard = false } = {}) {
  await newSampleProject(page);
  await page.evaluate((keepBoard) => {
    const p = window.__wirepath!.plan()!;
    const boards = new Set(p.catalog.deviceTypes.filter((t) => t.kind === "board").map((t) => t.id));
    const deviceIds = p.devices.filter((d) => !(keepBoard && boards.has(d.type))).map((d) => d.id);
    window.__wirepath!.edit({ type: "deleteDevices", deviceIds });
  }, keepBoard);
  const p = await plan(page);
  const space = p.spaces.find((s) => s.kind === "room" && s.name === "Bedroom 1")!;
  if (space.kind === "outdoor") throw new Error("not a room");
  const outline = space.polygon.outline;
  const edges = outline.map((a, i) => [a, outline[(i + 1) % outline.length]!] as const);
  // Clear of Openings at the spots used below (30, 50 and 70 % along), at socket, switch and wall light height.
  const clearAt = (q: Pt) =>
    p.wallFaces
      .filter((f) => onSegment(q, f.a, f.b))
      .every((f) =>
        [300, 1050, 2000].every((h) => openingAt(p, f.id, distanceAlongFace(f, q), h) === undefined),
      );
  const along = ([a, b]: readonly [Pt, Pt], t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const clear = edges.filter((edge) =>
    [0.28, 0.3, 0.32, 0.48, 0.5, 0.52, 0.68, 0.7, 0.72].every((t) => clearAt(along(edge, t))),
  );
  const [longest, next] = clear.sort(
    ([a, b], [c, d]) => Math.hypot(d.x - c.x, d.y - c.y) - Math.hypot(b.x - a.x, b.y - a.y),
  );
  const box = (await page.locator(`[data-room="${space.id}"]`).boundingBox())!;
  const xs = outline.map((q) => q.x);
  const ys = outline.map((q) => q.y);
  const scale = box.width / (Math.max(...xs) - Math.min(...xs));
  const screen = (q: Pt) => ({
    x: box.x + (q.x - Math.min(...xs)) * scale,
    y: box.y + (q.y - Math.min(...ys)) * scale,
  });
  const inside = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  /** Points along an outline edge, `px` pixels from it into the room. */
  const pointer = ([edgeA, edgeB]: readonly [Pt, Pt]) => {
    const a = screen(edgeA);
    const b = screen(edgeB);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const inward = { x: inside.x - mid.x, y: inside.y - mid.y };
    const norm = Math.hypot(inward.x, inward.y) || 1;
    const at = (t: number, px = 3): Pt => ({
      x: a.x + (b.x - a.x) * t + (inward.x / norm) * px,
      y: a.y + (b.y - a.y) * t + (inward.y / norm) * px,
    });
    return { at, lengthPx: Math.hypot(b.x - a.x, b.y - a.y) };
  };
  const { at, lengthPx } = pointer(longest!);
  const other = next === undefined ? null : pointer(next).at;
  await page.keyboard.press("e");
  return { at, other, lengthPx, scale };
}

async function clickAt(page: Page, p: Pt) {
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.up();
}

test.use({ viewport: { width: 1400, height: 1000 } });

test("a socket by a socket is a Horizontal group; a switch onto a socket a Vertical one; Alt places apart", async ({
  page,
}) => {
  const { at, lengthPx, scale } = await bedroomFace(page);
  // 4 cm along the face (offsets go in 5 cm steps) is well within the 10 cm a device snaps from.
  const nudge = (40 * scale) / lengthPx;

  // A socket, then a socket just beside it: one Horizontal group of two, side by side at 300 mm.
  await page.getByRole("button", { name: /^Socket/ }).click();
  await clickAt(page, at(0.3));
  await page.mouse.move(at(0.3 + nudge).x, at(0.3 + nudge).y);
  // The ghost shows the group it would make: one socket symbol with "2".
  await expect(page.locator("[data-tool-overlay='device'] [data-group-count]")).toHaveText("2");
  await clickAt(page, at(0.3 + nudge));
  let p = await plan(page);
  expect(p.devices).toHaveLength(2);
  expect(p.deviceGroups).toEqual([
    { id: "device-group-1", arrangement: "horizontal", deviceIds: expect.any(Array) },
  ]);
  const [first, second] = await spots(page);
  expect(first![2]).toBe(300);
  expect(second![2]).toBe(300);
  expect(Math.abs((second![1] as number) - (first![1] as number))).toBe(71);
  // On the plan: one outline, one socket symbol with the count "2".
  await page.mouse.move(at(0.6, 60).x, at(0.6, 60).y);
  await expect(page.locator("[data-devices] [data-device-group]")).toHaveCount(1);
  await expect(page.locator("[data-devices] [data-group-count]")).toHaveText("2");

  // A socket further along, then a switch onto it: a Vertical group, switch on its line at 1050 mm.
  await clickAt(page, at(0.7));
  await page.getByRole("button", { name: /^Switch/ }).click();
  await clickAt(page, at(0.7 + nudge));
  p = await plan(page);
  expect(p.deviceGroups).toHaveLength(2);
  const vertical = p.deviceGroups[1]!;
  expect(vertical.arrangement).toBe("vertical");
  const members = vertical.deviceIds.map((id) => p.devices.find((d) => d.id === id)!);
  expect(members.map((d) => (d.mount === "ceiling" ? null : [d.type, d.heightMm]))).toEqual([
    ["socket", 300],
    ["switch", 1050],
  ]);
  expect(new Set(members.map((d) => (d.mount === "ceiling" ? null : d.offsetMm))).size).toBe(1);
  // Mixed kinds: one icon per member.
  await page.mouse.move(at(0.5, 60).x, at(0.5, 60).y);
  await expect(page.locator(`[data-device-group="${vertical.id}"] [data-group-icon]`)).toHaveCount(2);

  // With Alt held a socket beside a device is placed apart: no group joins it.
  await page.getByRole("button", { name: /^Socket/ }).click();
  await page.keyboard.down("Alt");
  await clickAt(page, at(0.3 - nudge));
  await page.keyboard.up("Alt");
  p = await plan(page);
  expect(p.devices).toHaveLength(5);
  expect(p.deviceGroups.flatMap((g) => g.deviceIds)).toHaveLength(4);

  // A click on a member selects the whole group; the Inspector shows its Device group section.
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await clickAt(page, at(0.7, 8));
  await expect(page.getByRole("region", { name: "Device group" })).toBeVisible();
  const selected = await page.evaluate(() => window.__wirepath!.selection().map((i) => i.id));
  expect(selected.sort()).toEqual([...vertical.deviceIds].sort());
  // A close look at both groups for the record: zoom in at the face.
  const middle = at(0.5);
  await page.mouse.move(middle.x, middle.y);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -200);
  await page.screenshot({
    path: test.info().outputPath("device-groups.png"),
    clip: { x: middle.x - 300, y: middle.y - 200, width: 600, height: 400 },
  });

  // Undo takes the Alt-placed socket back, then the switch: its group goes with it.
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  p = await plan(page);
  expect(p.devices).toHaveLength(3);
  expect(p.deviceGroups.map((g) => g.arrangement)).toEqual(["horizontal"]);

  // Any wall device but the board groups: a wall light onto a switch is Vertical, at its own 2000 mm.
  await page.keyboard.press("e");
  await page.getByRole("button", { name: /^Switch/ }).click();
  await clickAt(page, at(0.5));
  await page.getByRole("button", { name: /^Wall light/ }).click();
  await clickAt(page, at(0.5 + nudge));
  p = await plan(page);
  const lit = p.deviceGroups[1]!;
  expect(lit.arrangement).toBe("vertical");
  expect(
    lit.deviceIds
      .map((id) => p.devices.find((d) => d.id === id)!)
      .map((d) => (d.mount === "ceiling" ? null : [d.type, d.heightMm])),
  ).toEqual([
    ["switch", 1050],
    ["light-wall", 2000],
  ]);
});

test("the Inspector arranges a group: Alignment, a member's height, Ungroup", async ({ page }) => {
  const { at, lengthPx, scale } = await bedroomFace(page);
  const nudge = (40 * scale) / lengthPx;
  await page.getByRole("button", { name: /^Socket/ }).click();
  await clickAt(page, at(0.3));
  await clickAt(page, at(0.3 + nudge));
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await clickAt(page, at(0.3, 8));
  const section = page.getByRole("region", { name: "Device group" });
  await expect(section).toBeVisible();
  await expect(section.getByRole("button", { name: "Horizontal" })).toHaveAttribute("aria-pressed", "true");

  // Alignment: Vertical stacks the members one box (71 mm) apart on one line, in one undo step.
  await section.getByRole("button", { name: "Vertical" }).click();
  let p = await plan(page);
  expect(p.deviceGroups[0]!.arrangement).toBe("vertical");
  let heights = p.devices.map((d) => (d.mount === "ceiling" ? 0 : d.heightMm)).sort((a, b) => a - b);
  expect(heights).toEqual([300, 371]);
  expect(new Set(p.devices.map((d) => (d.mount === "ceiling" ? 0 : d.offsetMm))).size).toBe(1);

  // A member's own height: only that member moves; one that hits the other is refused.
  const height = section.getByRole("textbox", { name: "Member 2 height" });
  await height.fill("900 mm");
  await height.press("Enter");
  p = await plan(page);
  heights = p.devices.map((d) => (d.mount === "ceiling" ? 0 : d.heightMm)).sort((a, b) => a - b);
  expect(heights).toEqual([300, 900]);
  await height.fill("320 mm");
  await height.press("Enter");
  await expect(section.getByRole("alert")).toContainText("hits another device");
  expect(await spots(page)).toHaveLength(2);

  // Ungroup: the devices stay, the group is gone.
  const before = await spots(page);
  await section.getByRole("button", { name: "Ungroup" }).click();
  p = await plan(page);
  expect(p.deviceGroups).toEqual([]);
  expect(await spots(page)).toEqual(before);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await plan(page)).deviceGroups).toHaveLength(1);
});
