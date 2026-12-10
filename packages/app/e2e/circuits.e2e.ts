import { expect, test } from "@playwright/test";
import { newSampleProject } from "./helpers.ts";

test("Circuits page: drag a symbol to another card, edit a Circuit in the dialog, Back to suggestions", async ({
  page,
}) => {
  await newSampleProject(page);
  await page.getByRole("tab", { name: "Circuits" }).click();
  const locked = () =>
    page.evaluate(() => window.__wirepath!.plan()!.circuits.flatMap((c) => c.lockedDeviceIds).length);

  const s2 = page.getByRole("article", { name: /^S2 / });
  const s1 = page.getByRole("article", { name: /^S1 / });
  await s2.getByRole("img", { name: "Socket" }).first().dragTo(s1);
  await expect.poll(locked).toBe(1);
  await expect(page.getByText("1 locked")).toBeVisible();

  await page.getByRole("button", { name: /Back to suggestions/ }).click();
  await expect.poll(locked).toBe(0);

  await page.getByRole("button", { name: /^Edit S3 / }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("status")).toContainText("Nothing changes yet");
  await dialog
    .getByRole("region", { name: "Sockets" })
    .locator("[role=checkbox][aria-checked=false]")
    .first()
    .click();
  await expect(dialog.getByRole("status")).toContainText(/^Save moves/);
  await page.screenshot({ path: "/tmp/s177/dialog.png" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect.poll(locked).toBe(1);
  await page.screenshot({ path: "/tmp/s177/page.png" });
});
