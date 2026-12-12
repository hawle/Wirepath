import { expect, test } from "@playwright/test";
import { newSampleProject, routed, showLayout, statusBar } from "./helpers.ts";

test("Switch links: Add switch from a card, link a switch to another room's light, Add switch on the wiring tag in the Inspector", async ({
  page,
}) => {
  await newSampleProject(page);
  const unswitched = () =>
    page.evaluate(() => {
      const plan = window.__wirepath!.plan()!;
      const switched = new Set(plan.switchedOutputs.flatMap((o) => o.lightIds));
      const lights = plan.devices.filter((d) => d.type.startsWith("light"));
      return lights.filter((d) => !switched.has(d.id)).length;
    });
  await expect.poll(unswitched).toBe(5);

  await page.getByRole("tab", { name: "Circuits" }).click();
  const garage = page.getByRole("article", { name: /^L5 / });
  await garage.getByRole("note").getByRole("button", { name: "Add switch" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Switch added in Garage" })).toBeVisible();
  await expect.poll(unswitched).toBe(4);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/circuits.png` });

  await page
    .getByRole("article", { name: /^L3 / })
    .getByRole("note")
    .getByRole("button", { name: "Link switches" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "Bedroom 1 switch turns on Bedroom 2 ceiling light" }).click();
  await expect(dialog.getByRole("status").last()).toContainText("Save changes 1 switch link.");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/links.png` });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect.poll(unswitched).toBe(3);

  // The Kitchen light's "no switch" tag in L1's wiring, in the docked Inspector.
  await page.getByRole("button", { name: /^Show L1 .* in the Inspector$/ }).click();
  await page
    .getByRole("complementary", { name: "Inspector" })
    .getByRole("region", { name: "Wiring" })
    .getByRole("button", { name: /^Add a switch for Light, Kitchen/ })
    .click();
  await expect.poll(unswitched).toBe(2);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/diagram.png` });
});

test("Switch links on the plan: a selected switch shows its lights; Pick on plan links another room's light and its switched line follows; in 3D too", async ({
  page,
}) => {
  await newSampleProject(page);
  await routed(page);
  // The Bedroom 1 switch turns on the Bedroom 1 light; the Bedroom 2 light has no switch.
  const ids = await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const room = (name: string) => plan.spaces.find((s) => s.name === name)!.id;
    const device = (type: string, name: string) =>
      plan.devices.find((d) => d.type === type && d.spaceId === room(name))!.id;
    return {
      sw: device("switch", "Bedroom 1"),
      own: device("light-ceiling", "Bedroom 1"),
      far: device("light-ceiling", "Bedroom 2"),
      farBox: `box:${room("Bedroom 2")}:room-junction:1.5`,
    };
  });
  const link = () =>
    page.evaluate(
      (sw) =>
        window
          .__wirepath!.plan()!
          .switchedOutputs.filter((o) => o.switches.some((s) => s.deviceId === sw && s.gang === 1))
          .map((o) => ({ lightIds: o.lightIds, locked: o.locked })),
      ids.sw,
    );
  /** The Hub link into Bedroom 2's box: it carries Bedroom 1's switched line once the light is linked. */
  const intoFarBox = () =>
    page.evaluate(
      (box) =>
        window
          .__wirepath!.plan()!
          .cables.filter((c) => c.kind === "hub-link" && c.to === box)
          .map((c) => c.type),
      ids.farBox,
    );
  const onPlan = async (id: string) => {
    const box = (await page.locator(`[data-devices] [data-device="${id}"]`).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const linked = (id: string) => page.locator(`[data-devices] [data-device="${id}"][data-tone="linked"]`);
  expect(await link()).toEqual([{ lightIds: [ids.own], locked: false }]);
  expect(await intoFarBox()).toEqual(["nym-j-3x1.5"]);

  await onPlan(ids.sw);
  await expect
    .poll(() => page.evaluate(() => window.__wirepath!.selection()))
    .toEqual([{ kind: "device", id: ids.sw }]);
  await expect(linked(ids.own)).toHaveCount(1);
  await expect(linked(ids.far)).toHaveCount(0);
  const links = page
    .getByRole("complementary", { name: "Inspector" })
    .getByRole("region", { name: "Switch links" });
  await expect(links.getByRole("listitem")).toHaveText(["Ceiling lightBedroom 1"]);

  await links.getByRole("button", { name: "Pick on plan" }).click();
  await expect(statusBar(page)).toContainText("Click a light on the plan or in 3D to link or unlink it.");
  await onPlan(ids.far);
  await expect.poll(link).toEqual([{ lightIds: [ids.own, ids.far], locked: true }]);
  await expect(linked(ids.far)).toHaveCount(1);
  await expect(links.getByRole("listitem")).toHaveText(["Ceiling lightBedroom 1", "Ceiling lightBedroom 2"]);
  expect(await page.evaluate(() => window.__wirepath!.selection())).toEqual([{ kind: "device", id: ids.sw }]);
  // The light's switched line now comes from the switch's side: the Hub link into its room
  // carries it (5 cores instead of 3), and the routes are worked out again.
  await expect.poll(intoFarBox).toEqual(["nym-j-5x1.5"]);
  await routed(page);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pick-on-plan.png` });
  await page.keyboard.press("Escape");
  await expect(links.getByRole("button", { name: "Pick on plan" })).toHaveAttribute("aria-pressed", "false");

  // In 3D: selecting the switch there gives both its lights the linked look.
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__wirepath!.selection())).toEqual([]);
  await showLayout(page, "3D");
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
  await page.waitForTimeout(800); // the camera opens on an animated move
  const at = await page.evaluate((sw) => {
    const api = window.__wirepath!.view3d()!;
    const o = api.objects().find((x) => x.kind === "device" && x.id === sw)!;
    return api.screenPoint(o.name);
  }, ids.sw);
  expect(at).not.toBeNull();
  await page.mouse.click(at!.x, at!.y);
  await expect
    .poll(() => page.evaluate(() => window.__wirepath!.selection()))
    .toEqual([{ kind: "device", id: ids.sw }]);
  const highlighted = () =>
    page.evaluate(() => {
      const scene = window.__wirepath!.view3d()!.three.scene as {
        getObjectByName(n: string): { children: unknown[] } | undefined;
      };
      return scene.getObjectByName("linked-highlight")?.children.length ?? 0;
    });
  // A tint and an outline over each of the two lights.
  await expect.poll(highlighted).toBeGreaterThanOrEqual(4);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/linked-3d.png` });
});
