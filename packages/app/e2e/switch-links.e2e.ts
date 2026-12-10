import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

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
