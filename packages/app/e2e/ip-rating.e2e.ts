import { expect, test, type Page } from "@playwright/test";
import { derive, type Plan } from "@wirepath/engine";
import { hide3d, newSampleProject, openInspector } from "./helpers.ts";

/** The IP rating is picked from a list, with what each rating means (#334). */

const planOf = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);
const ipWarnings = (plan: Plan) => derive(plan).warnings.filter((w) => w.ruleId === "ip-rating-by-room-type");

test("pick IP44 on a bathroom socket: its Warning goes; Type default brings it back", async ({ page }) => {
  await newSampleProject(page);
  await hide3d(page);
  await openInspector(page);

  const plan = await planOf(page);
  const warning = ipWarnings(plan).find((w) => {
    const d = plan.devices.find((x) => x.id === w.objectIds[0]);
    return d?.type === "socket" && plan.spaces.find((s) => s.id === d.spaceId)?.roomType === "bathroom";
  });
  expect(warning, "the sample house has an IP Warning on a bathroom socket").toBeDefined();
  const id = warning!.objectIds[0]!;
  const before = ipWarnings(plan).length;
  await page.evaluate((id) => window.__wirepath!.select([{ kind: "device", id }]), id);

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const field = inspector.getByRole("combobox", { name: "IP rating" });
  await expect(field).toHaveText("Type default (IP20)");
  await expect(inspector.getByText("IP20: Dust: fingers (≥ 12 mm) · Water: none")).toBeVisible();

  // The list: Type default first, then the 11 codes, each with its typical use.
  await field.click();
  const options = page.getByRole("listbox").getByRole("option");
  await expect(options).toHaveCount(12);
  await expect(options.first()).toHaveText("Type default (IP20)");
  await expect(options.nth(6)).toHaveText("IP44 Bathroom (away from the mirror), covered terrace");
  await options.nth(6).click();

  await expect(field).toHaveText("IP44");
  await expect(inspector.getByText("IP44: Dust: wire (≥ 1 mm) · Water: splashing water")).toBeVisible();
  expect((await planOf(page)).devices.find((d) => d.id === id)!.ipRating).toBe(44);
  expect(ipWarnings(await planOf(page))).toHaveLength(before - 1);

  // One undo step.
  await page.keyboard.press("Control+z");
  await expect(field).toHaveText("Type default (IP20)");
  await page.keyboard.press("Control+Shift+z");
  await expect(field).toHaveText("IP44");

  // Type default clears the override: the Warning is back.
  await field.click();
  await page.getByRole("listbox").getByRole("option").first().click();
  await expect(field).toHaveText("Type default (IP20)");
  expect((await planOf(page)).devices.find((d) => d.id === id)!.ipRating).toBeUndefined();
  expect(ipWarnings(await planOf(page))).toHaveLength(before);
});

test("a saved rating outside the list stays; several ratings show Mixed", async ({ page }) => {
  await newSampleProject(page);
  await hide3d(page);
  await openInspector(page);
  const ids = (await planOf(page)).devices.filter((d) => d.type === "socket").map((d) => d.id);
  await page.evaluate(
    (ids) =>
      window.__wirepath!.edit({
        type: "batch",
        edits: [
          { type: "updateDevice", deviceId: ids[0]!, changes: { overrides: { ipRating: 50 } } },
          { type: "updateDevice", deviceId: ids[1]!, changes: { overrides: { ipRating: 44 } } },
        ],
      }),
    ids,
  );
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const field = inspector.getByRole("combobox", { name: "IP rating" });

  await page.evaluate((id) => window.__wirepath!.select([{ kind: "device", id }]), ids[0]!);
  await expect(field).toHaveText("IP50");
  await expect(inspector.getByText("IP50: Dust: dust-protected · Water: none")).toBeVisible();

  await page.evaluate(
    (ids) => window.__wirepath!.select(ids.map((id) => ({ kind: "device" as const, id }))),
    ids.slice(0, 2),
  );
  await expect(field).toHaveText("Mixed");
  await field.click();
  await page.getByRole("option", { name: /^IP65/ }).click();
  const devices = (await planOf(page)).devices;
  expect(ids.slice(0, 2).map((id) => devices.find((d) => d.id === id)!.ipRating)).toEqual([65, 65]);
  await page.keyboard.press("Control+z");
  const undone = (await planOf(page)).devices;
  expect(ids.slice(0, 2).map((id) => undone.find((d) => d.id === id)!.ipRating)).toEqual([50, 44]);
});
