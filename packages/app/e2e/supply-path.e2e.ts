import { expect, test } from "@playwright/test";
import { newSampleProject, routed, showLayout, viewControls } from "./helpers.ts";

/*
 * Isolate → Supply path (#187): a selected device with cables isolates its Supply path, the
 * Inspector lists it, Show all ends it, and with Routes off the option is disabled.
 */

test("Isolate a selected device's Supply path, in 2D and 3D", async ({ page }) => {
  await newSampleProject(page, { with3d: true });
  await routed(page);
  await showLayout(page, "Both");
  const deviceId = await page.evaluate(() => {
    const plan = window.__wirepath!.plan()!;
    const light = plan.cables.find((c) => c.kind === "switch-cable")!;
    const switchId = light.to;
    const gang = plan.switchedOutputs.find((o) => o.switches.some((s) => s.deviceId === switchId))!;
    return gang.lightIds[0]!;
  });
  await page.evaluate((id) => window.__wirepath!.select([{ kind: "device", id }]), deviceId);

  const isolate = viewControls(page).getByRole("button", { name: /^Isolate supply of/ });
  await isolate.click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Supply path" })).toBeVisible();
  await expect(inspector).toContainText(/Main board → .* · \d+ cables · [\d.]+ m/);
  await expect(page.getByTestId("supply-path-veil")).toBeVisible();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: test.info().outputPath("supply-path.png") });

  await inspector.getByRole("button", { name: "Show all" }).click();
  await expect(page.getByTestId("supply-path-veil")).toHaveCount(0);

  await page.getByRole("button", { name: "Routes", exact: true }).click();
  await expect(viewControls(page).getByRole("button", { name: /^Isolate supply of/ })).toBeDisabled();
});
