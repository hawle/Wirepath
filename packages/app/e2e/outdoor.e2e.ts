import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

const outdoorNames = (page: import("@playwright/test").Page) =>
  page.evaluate(() =>
    window
      .__wirepath!.plan()!
      .spaces.filter((s) => s.kind === "outdoor")
      .map((s) => s.name),
  );

test("Outdoor area: hatched outside the building, a click outside selects it, rename, no delete", async ({
  page,
}) => {
  await newSampleProject(page);
  await page.keyboard.press("PageDown");
  await expect(page.locator("[data-outdoor]")).toHaveCount(1);
  await page.screenshot({ path: "/tmp/outdoor.png" });

  await page.keyboard.press("v");
  const box = (await page.getByRole("img", { name: /floor plan/i }).boundingBox())!;
  await page.mouse.click(box.x + 6, box.y + 6);
  const panel = page.getByRole("region", { name: "Outdoor area" });
  await expect(panel).toBeVisible();

  await page.keyboard.press("Delete");
  expect(await outdoorNames(page)).toHaveLength(1);

  const name = panel.getByRole("textbox", { name: "Name" });
  await name.fill("Garden");
  await name.press("Enter");
  expect(await outdoorNames(page)).toEqual(["Garden"]);
  await name.blur();
  await page.keyboard.press("ControlOrMeta+z");
  expect(await outdoorNames(page)).not.toEqual(["Garden"]);
});
