import { expect, test, type Page } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

/** The 3D view's test hook, once its scene is on screen. */
async function waitFor3d(page: Page) {
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
}
const camera = (page: Page) => page.evaluate(() => window.__wirepath!.view3d()!.camera());
/** Wait until the camera stops moving, and give its pose. */
async function settledCamera(page: Page) {
  let last = await camera(page);
  for (;;) {
    await page.waitForTimeout(150);
    const now = await camera(page);
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
}

test("the sample house opens in split view with a WebGL scene of its Walls, Openings and slab", async ({
  page,
}) => {
  await newSampleProject(page, { with3d: true });
  const panels = page.getByRole("group", { name: "Panels" });
  await expect(panels.getByRole("button", { name: "2D" })).toHaveAttribute("aria-pressed", "true");
  await expect(panels.getByRole("button", { name: "3D" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("separator", { name: "Resize the 2D and 3D panels" })).toBeVisible();
  // 2D on the left, 3D on the right.
  const plan2d = (await page.getByTestId("panel-2d").boundingBox())!;
  const view3d = (await page.getByTestId("panel-3d").boundingBox())!;
  expect(plan2d.x).toBeLessThan(view3d.x);

  const canvas = page.getByTestId("panel-3d").locator("canvas");
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.getContext("webgl2") !== null)).toBe(true);
  await waitFor3d(page);

  const scene = await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const objects = window.__wirepath!.view3d()!.objects();
    const names = new Set(objects.map((o) => o.name));
    const walls = objects.filter((o) => o.kind === "wall");
    return {
      walls: walls.length,
      wallsInPlan: plan.walls.filter((w) => w.faceIds.length === 2).length,
      openings: plan.openings.filter((o) => names.has(`opening:${o.id}`)).length,
      openingsInPlan: plan.openings.length,
      glass: objects.filter((o) => o.kind === "glass").length,
      windows: plan.openings.filter((o) => o.kind === "window").length,
      wallTop: Math.max(...walls.map((w) => w.max[1])),
      slab: objects.find((o) => o.kind === "slab"),
    };
  });
  expect(scene.walls).toBe(scene.wallsInPlan);
  expect(scene.walls).toBeGreaterThan(10);
  expect(scene.openings).toBe(scene.openingsInPlan);
  expect(scene.glass).toBe(scene.windows);
  expect(scene.wallTop).toBeGreaterThan(2);
  expect(scene.slab?.min[1]).toBeCloseTo(-0.2);
  expect(scene.slab?.max[1]).toBeCloseTo(0);
});

test("panel layout and camera last for the session; a reload is back to the default", async ({ page }) => {
  await newSampleProject(page, { with3d: true });
  await waitFor3d(page);
  const initial = await settledCamera(page);

  // Orbit by dragging in the 3D panel.
  const box = (await page.getByTestId("panel-3d").locator("canvas").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 30, { steps: 8 });
  await page.mouse.up();
  const orbited = await settledCamera(page);
  expect(orbited).not.toEqual(initial);

  // Turning 3D off and on keeps the camera.
  await page.keyboard.press("Alt+Digit3");
  await expect(page.getByTestId("panel-3d")).toBeHidden();
  await page.keyboard.press("Alt+Digit3");
  await waitFor3d(page);
  expect(await settledCamera(page)).toEqual(orbited);

  // 2D off: the 3D rail. Then reload: the project reopens in split view with the default camera.
  await page.getByRole("group", { name: "Panels" }).getByRole("button", { name: "2D" }).click();
  await expect(page.getByRole("navigation", { name: "3D view" })).toBeVisible();
  // The scene fills the stage, header or not.
  const stage = (await page.getByRole("main").boundingBox())!;
  await expect
    .poll(async () => (await page.getByTestId("panel-3d").locator("canvas").boundingBox())?.height ?? 0)
    .toBeGreaterThan(stage.height * 0.9);
  await page.reload();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "From the sample house" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await expect(page.getByTestId("panel-2d")).toBeVisible();
  await expect(page.getByTestId("panel-3d")).toBeVisible();
  await waitFor3d(page);
  expect(await settledCamera(page)).toEqual(initial);
});

test("the Top preset looks straight down; dragging the divider keeps the 2D zoom and centre", async ({
  page,
}) => {
  await newSampleProject(page, { with3d: true });
  await waitFor3d(page);
  await page.getByRole("toolbar", { name: "3D camera" }).getByRole("button", { name: "Top" }).click();
  const top = await settledCamera(page);
  expect(top.position[1] - top.target[1]).toBeGreaterThan(5);
  expect(Math.abs(top.position[0] - top.target[0])).toBeLessThan(0.05);

  const centreOf2d = () =>
    page.evaluate(() => {
      const svg = document.querySelector<SVGSVGElement>("[data-testid=panel-2d] svg[role=img]")!;
      const r = svg.getBoundingClientRect();
      const m = svg.querySelector("g")!.transform.baseVal.consolidate()!.matrix;
      return { scale: m.a, x: (r.width / 2 - m.e) / m.a, y: (r.height / 2 - m.f) / m.a };
    });
  const before = await centreOf2d();
  const divider = (await page.getByRole("separator", { name: "Resize the 2D and 3D panels" }).boundingBox())!;
  await page.mouse.move(divider.x + divider.width / 2, divider.y + divider.height / 2);
  await page.mouse.down();
  await page.mouse.move(divider.x - 200, divider.y + divider.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await page.getByTestId("panel-2d").boundingBox())!.width)
    .toBeLessThan(divider.x - 150);
  const after = await centreOf2d();
  expect(after.scale).toBeCloseTo(before.scale, 6);
  expect(after.x).toBeCloseTo(before.x, 0);
  expect(after.y).toBeCloseTo(before.y, 0);
});
