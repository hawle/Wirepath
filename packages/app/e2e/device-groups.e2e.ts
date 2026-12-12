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
    { id: "device-group-1", alignment: "horizontal", deviceIds: expect.any(Array) },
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
  expect(vertical.alignment).toBe("vertical");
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
  expect(p.deviceGroups.map((g) => g.alignment)).toEqual(["horizontal"]);

  // Any wall device but the board groups: a wall light onto a switch is Vertical, at its own 2000 mm.
  await page.keyboard.press("e");
  await page.getByRole("button", { name: /^Switch/ }).click();
  await clickAt(page, at(0.5));
  await page.getByRole("button", { name: /^Wall light/ }).click();
  await clickAt(page, at(0.5 + nudge));
  p = await plan(page);
  const lit = p.deviceGroups[1]!;
  expect(lit.alignment).toBe("vertical");
  expect(
    lit.deviceIds
      .map((id) => p.devices.find((d) => d.id === id)!)
      .map((d) => (d.mount === "ceiling" ? null : [d.type, d.heightMm])),
  ).toEqual([
    ["switch", 1050],
    ["light-wall", 2000],
  ]);
});

test("the Inspector sets a group's Alignment, a member's height, Ungroup", async ({ page }) => {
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

  // Alignment: Vertical puts the members on one line, one box (71 mm) apart, in one undo step.
  await section.getByRole("button", { name: "Vertical" }).click();
  let p = await plan(page);
  expect(p.deviceGroups[0]!.alignment).toBe("vertical");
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

test("the Inspector deletes one member; deleting down to one dissolves the group", async ({ page }) => {
  const { at, lengthPx, scale } = await bedroomFace(page);
  const nudge = (40 * scale) / lengthPx;
  // Three sockets side by side: one Horizontal group.
  await page.getByRole("button", { name: /^Socket/ }).click();
  await clickAt(page, at(0.3));
  await clickAt(page, at(0.3 + nudge));
  await clickAt(page, at(0.3 + 2 * nudge));
  let p = await plan(page);
  expect(p.deviceGroups.map((g) => g.deviceIds.length)).toEqual([3]);
  const [first, , third] = p.deviceGroups[0]!.deviceIds;
  const spotOf = (q: typeof p, id: string | undefined) => {
    const d = q.devices.find((x) => x.id === id)!;
    return d.mount === "ceiling" ? null : [d.offsetMm, d.heightMm];
  };
  const before = [spotOf(p, first), spotOf(p, third)];
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await clickAt(page, at(0.3, 8));
  const section = page.getByRole("region", { name: "Device group" });
  await expect(section.getByRole("listitem")).toHaveCount(3);

  // The middle member goes; the other two keep their group and their spots.
  await section.getByRole("button", { name: "Delete Member 2" }).click();
  p = await plan(page);
  expect(p.deviceGroups.map((g) => g.deviceIds)).toEqual([[first, third]]);
  expect([spotOf(p, first), spotOf(p, third)]).toEqual(before);
  await expect(section.getByRole("listitem")).toHaveCount(2);

  // Down to one: the group is gone and the device left is a plain device, still selected. (The
  // pointer rests on the next member's Delete now, whose tooltip covers the row above: off it first.)
  await page.mouse.move(0, 0);
  await section.getByRole("button", { name: "Delete Member 1" }).click();
  p = await plan(page);
  expect(p.deviceGroups).toEqual([]);
  expect(p.devices.map((d) => d.id)).toEqual([third]);
  expect(spotOf(p, third)).toEqual(before[1]);
  await expect(section).toBeHidden();
  expect(await page.evaluate(() => window.__wirepath!.selection().map((i) => i.id))).toEqual([third]);

  // Each delete is one undo step.
  await page.keyboard.press("ControlOrMeta+z");
  p = await plan(page);
  expect(p.deviceGroups.map((g) => g.deviceIds)).toEqual([[first, third]]);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await plan(page)).deviceGroups.map((g) => g.deviceIds.length)).toEqual([3]);
});

/** Press at `from`, drag to `to` and release, with Alt held throughout when `alt`. */
async function dragFrom(page: Page, from: Pt, to: Pt, { alt = false } = {}) {
  if (alt) await page.keyboard.down("Alt");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  if (alt) await page.keyboard.up("Alt");
}

/** Where the routes on screen run once routing is done (their legs, as JSON to compare), or null while it runs. */
const routesNow = (page: Page) =>
  page.evaluate(() => {
    const r = window.__wirepath!.routing();
    return r.running || r.result === null ? null : JSON.stringify(r.result.routeLegs);
  });

/** Wait for the routes to settle different from `before`, and return them. */
async function routesChanged(page: Page, before: string | null) {
  await expect.poll(async () => ((await routesNow(page)) ?? before) !== before).toBe(true);
  return (await routesNow(page))!;
}

test("dragging moves a whole group; Alt pulls one member out; a plain device dropped by another joins it", async ({
  page,
}) => {
  const { at, other, lengthPx, scale } = await bedroomFace(page, { keepBoard: true });
  expect(other).not.toBeNull();
  const nudge = (40 * scale) / lengthPx;
  const newest = async () => (await plan(page)).devices.at(-1)!.id;
  const spotOf = async (id: string) => {
    const d = (await plan(page)).devices.find((x) => x.id === id)!;
    return d.mount === "ceiling" ? null : { face: d.wallFaceId, offset: d.offsetMm, height: d.heightMm };
  };
  const groups = async () => (await plan(page)).deviceGroups.map((g) => [g.alignment, g.deviceIds]);

  // A switch onto a socket (a Vertical group), and a second switch on its own further along.
  await page.getByRole("button", { name: /^Socket/ }).click();
  await clickAt(page, at(0.3));
  const socket = await newest();
  await page.getByRole("button", { name: /^Switch/ }).click();
  await clickAt(page, at(0.3 + nudge));
  const upper = await newest();
  await clickAt(page, at(0.7));
  const lone = await newest();
  expect(await groups()).toEqual([["vertical", [socket, upper]]]);
  const home = (await spotOf(socket))!;
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await expect.poll(() => routesNow(page)).not.toBeNull();
  let routes = await routesNow(page);

  // The whole group onto another face of the room: both move, on one line, heights kept; its
  // routes follow (as after every drop below); one undo step takes both back.
  await dragFrom(page, at(0.3, 7), other!(0.5));
  const moved = (await spotOf(socket))!;
  expect(moved.face).not.toBe(home.face);
  expect(await spotOf(upper)).toEqual({ face: moved.face, offset: moved.offset, height: 1050 });
  expect(moved.height).toBe(300);
  expect(await groups()).toEqual([["vertical", [socket, upper]]]);
  routes = await routesChanged(page, routes);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await spotOf(socket)).toEqual(home);
  expect(await spotOf(upper)).toEqual({ ...home, height: 1050 });
  routes = await routesChanged(page, routes);

  // Alt pulls the switch (its icon beyond the socket's, out from the wall) out of the pair: both
  // are plain devices, the switch where it was dropped, at its height.
  await dragFrom(page, at(0.3, 23), at(0.5), { alt: true });
  expect(await groups()).toEqual([]);
  expect(await spotOf(socket)).toEqual(home);
  expect(await spotOf(upper)).toMatchObject({ face: home.face, height: 1050 });
  expect((await spotOf(upper))!.offset).not.toBe(home.offset);
  routes = await routesChanged(page, routes);

  // The lone switch dropped by the plain socket joins it: a Vertical group, on its line at 1050 mm.
  await dragFrom(page, at(0.7, 7), at(0.3));
  expect(await groups()).toEqual([["vertical", [socket, lone]]]);
  expect(await spotOf(lone)).toEqual({ ...home, height: 1050 });
  routes = await routesChanged(page, routes);
  // The other switch dropped onto that group is its third member, one box (71 mm) above.
  await dragFrom(page, at(0.5, 7), at(0.3));
  expect(await groups()).toEqual([["vertical", [socket, lone, upper]]]);
  expect(await spotOf(upper)).toEqual({ ...home, height: 1121 });
  routes = await routesChanged(page, routes);

  // Alt pulls the socket (at the wall) out of the three: the two switches stay a group.
  await dragFrom(page, at(0.3, 7), at(0.6), { alt: true });
  expect(await groups()).toEqual([["vertical", [lone, upper]]]);
  expect(await spotOf(socket)).toMatchObject({ face: home.face, height: 300 });
  expect((await spotOf(socket))!.offset).not.toBe(home.offset);
  await routesChanged(page, routes);
  await expect(page.locator("[data-devices] [data-device-group]")).toHaveCount(1);
});

test("a selected group expands on the plan; a click on a member opens its own editor; dragging still moves the group", async ({
  page,
}) => {
  const { at, lengthPx, scale } = await bedroomFace(page);
  const nudge = (40 * scale) / lengthPx;
  // Two sockets side by side: one Horizontal group, drawn as one socket symbol with "2".
  await page.getByRole("button", { name: /^Socket/ }).click();
  await clickAt(page, at(0.3));
  await clickAt(page, at(0.3 + nudge));
  const [first, second] = (await plan(page)).deviceGroups[0]!.deviceIds;
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  const group = page.locator("[data-devices] [data-device-group]");
  const icon = (id: string) => group.locator(`[data-group-icon="${id}"]`);
  await expect(group.locator("[data-group-icon]")).toHaveCount(1);
  await expect(group.locator("[data-group-count]")).toHaveText("2");
  /** Click the middle of a member's icon on the plan. */
  const clickIcon = async (id: string) => {
    const box = (await icon(id).boundingBox())!;
    await clickAt(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  };

  // A click selects the group: the Inspector shows the group, the plan an icon per member.
  await clickAt(page, at(0.3, 8));
  await expect(page.getByRole("region", { name: "Device group" })).toBeVisible();
  await expect(group.locator("[data-group-icon]")).toHaveCount(2);
  await expect(group.locator("[data-group-count]")).toHaveCount(0);

  // A click on a member's icon opens that device's own editor, the group still selected; the
  // member is marked on the plan.
  await clickIcon(second!);
  const editor = page.getByRole("region", { name: "Device" });
  await expect(editor.getByRole("button", { name: "Back to the group" })).toBeVisible();
  await expect(icon(second!)).toHaveAttribute("data-tone", "selected");
  await expect(icon(first!)).not.toHaveAttribute("data-tone", "selected");
  const selected = async () =>
    (await page.evaluate(() => window.__wirepath!.selection().map((i) => i.id))).sort();
  expect(await selected()).toEqual([first, second].sort());
  // Its gangs are edited there, on that device only.
  const gangs = editor.getByRole("textbox", { name: "Gangs" });
  await gangs.fill("2");
  await gangs.press("Enter");
  const gangsOf = async (id: string) => (await plan(page)).devices.find((d) => d.id === id)?.gangs;
  expect(await gangsOf(second!)).toBe(2);
  expect(await gangsOf(first!)).toBeUndefined();

  // A click on the other member switches the editor to it.
  await clickIcon(first!);
  await expect(icon(first!)).toHaveAttribute("data-tone", "selected");
  await expect(icon(second!)).not.toHaveAttribute("data-tone", "selected");
  await gangs.fill("3");
  await gangs.press("Enter");
  expect(await gangsOf(first!)).toBe(3);
  expect(await gangsOf(second!)).toBe(2);

  // Pressing a member and dragging moves the whole group, which stays selected.
  const offsets = async () => (await plan(page)).devices.map((d) => (d.mount === "ceiling" ? 0 : d.offsetMm));
  const before = await offsets();
  const from = (await icon(second!).boundingBox())!;
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const shift = { x: at(0.5).x - at(0.3).x, y: at(0.5).y - at(0.3).y };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + shift.x / 2, start.y + shift.y / 2, { steps: 5 });
  await page.mouse.move(start.x + shift.x, start.y + shift.y, { steps: 5 });
  await page.mouse.up();
  const after = await offsets();
  expect(after[0]).not.toBe(before[0]);
  expect(after[1]! - after[0]!).toBe(before[1]! - before[0]!);
  expect(await selected()).toEqual([first, second].sort());
  await expect(icon(second!)).toHaveAttribute("data-tone", "selected");

  // Back returns to the group; a click on the room clears the selection and the group closes up.
  await editor.getByRole("button", { name: "Back to the group" }).click();
  await expect(page.getByRole("region", { name: "Device group" })).toBeVisible();
  await expect(group.locator('[data-group-icon][data-tone="selected"]')).toHaveCount(0);
  await clickAt(page, at(0.5, 60));
  await expect(group.locator("[data-group-icon]")).toHaveCount(1);
});
