import { expect, test } from "@playwright/test";
import { newSampleProject, routed, showLayout } from "./helpers.ts";

/*
 * The BOM tab (#261): the sample house's routes give the Cable section; the detached Garage's
 * Feeder has no route, so the banner lists it; Project settings → BOM changes the metres, and
 * Show on plan goes to the Plan tab.
 */

test.use({ viewport: { width: 1600, height: 900 } });

test("the BOM counts the routed cables, follows Project settings → BOM, and shows an unrouted cable", async ({
  page,
}) => {
  await newSampleProject(page);
  await routed(page);
  await page.getByRole("tab", { name: "BOM" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bill of materials" })).toBeVisible();

  const cable = page.getByRole("list", { name: "Totals" }).getByRole("listitem", { name: "Cable" });
  await expect(cable).toContainText(/\d+ m/);
  const metres = async () => Number((await cable.textContent())!.match(/(\d+) m/)![1]);
  const before = await metres();
  expect(before).toBeGreaterThan(0);
  const section = page.getByRole("region", { name: "Cable" });
  await expect(section.getByRole("row", { name: /^MBCu \(NYM-J\) 3×1\.5$/ })).toBeVisible();

  await page.getByRole("button", { name: "Project settings → BOM" }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  await expect(dialog.getByRole("tab", { name: "BOM" })).toHaveAttribute("aria-selected", "true");
  const box = dialog.getByRole("textbox", { name: "Box slack" });
  await box.fill("1 m");
  await box.press("Enter");
  await expect(box).toHaveValue("1000 mm");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(metres).toBeGreaterThan(before);
  await page.keyboard.press("ControlOrMeta+z");
  await routed(page);
  await expect.poll(metres).toBe(before);

  await section.getByRole("button", { name: "MBCu (NYM-J) 3×1.5" }).click();
  await expect(section.getByRole("table", { name: "MBCu (NYM-J) 3×1.5 pieces" })).toBeVisible();
  await page.screenshot({ path: "test-results/bom.png" });
  const banner = page.getByRole("note");
  await expect(banner).toContainText("1 cable has no route and is not counted.");
  await expect(page.getByText(/^From the current routes: \d+ cables, 1 not routed\./)).toBeVisible();
  await banner.getByRole("button", { name: "Show on plan" }).click();
  await expect(page.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
});

test("a Segment row shows its Conduit fill, Show on plan draws it with its number, Back to BOM returns", async ({
  page,
}) => {
  await newSampleProject(page);
  await routed(page);
  await page.getByRole("tab", { name: "BOM" }).click();
  const totals = page.getByRole("list", { name: "Totals" });
  await expect(totals.getByRole("listitem", { name: "Conduit" })).toContainText(/\d+ m/);
  await expect(totals.getByRole("listitem", { name: "Segments" })).toContainText(/\d+/);
  await expect(
    page
      .getByRole("region", { name: "Conduit" })
      .getByRole("row", { name: /^MÜ I / })
      .first(),
  ).toBeVisible();

  const segments = page.getByRole("table", { name: "Segments" });
  await segments.getByRole("button", { name: "Segment #3", exact: true }).click();
  await expect(segments.getByText(/ mm² \(limit \d+ %\)$/)).toBeVisible();
  const scroller = page.locator("[data-bom-scroll]");
  const scrolled = await scroller.evaluate((el) => el.scrollTop);
  await segments.getByRole("button", { name: "Show on plan (2D + 3D)" }).click();

  await expect(page.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-segment-mark="3"]')).toBeVisible();
  const pill = page.locator("[data-back-to-bom]");
  await expect(pill).toContainText("#3");
  await page.screenshot({ path: "test-results/bom-segment.png" });

  // In 3D too: the Segment's outline and its number.
  await showLayout(page, "Both");
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
  const panel = page.getByTestId("panel-3d");
  await expect(page.locator('[data-segment-mark-3d="3"]')).toHaveText("#3");
  await expect
    .poll(() =>
      page.evaluate(() => {
        let found = false;
        const scene = window.__wirepath!.view3d()!.three.scene as {
          traverse(f: (o: { name: string }) => void): void;
        };
        scene.traverse((o) => {
          if (o.name === "segment-mark:3") found = true;
        });
        return found;
      }),
    )
    .toBe(true);
  await panel.screenshot({ path: "test-results/bom-segment-3d.png" });
  await showLayout(page, "Plan");
  await pill.getByRole("button", { name: "Back to BOM" }).click();
  await expect(page.getByRole("tab", { name: "BOM" })).toHaveAttribute("aria-selected", "true");
  await expect(segments.getByText(/ mm² \(limit \d+ %\)$/)).toBeVisible();
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(scrolled);
});

test("Export CSV previews the files and downloads a zip", async ({ page }) => {
  await newSampleProject(page);
  await routed(page);
  await page.getByRole("tab", { name: "BOM" }).click();
  await page.getByRole("button", { name: "Export CSV" }).click();
  const dialog = page.getByRole("dialog", { name: "Export CSV" });
  await expect(dialog.getByRole("figure", { name: "Preview of bom.csv" })).toContainText(
    "Section,Item,Spec,Qty,Unit,Note",
  );
  await dialog.getByRole("radio", { name: /Zip with 4 files/ }).click();
  await dialog.getByRole("radio", { name: /Semicolon/ }).click();
  await expect(dialog.getByRole("figure", { name: "Preview of joints.csv" })).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toMatch(/ – BOM\.zip$/);
  await expect(dialog).toBeHidden();
});

test("Print opens an A4 preview that, in print media, shows only light sheets", async ({ page }) => {
  await newSampleProject(page);
  await routed(page);
  await page.getByRole("tab", { name: "BOM" }).click();
  await page.getByRole("button", { name: "Print" }).click();
  const preview = page.getByRole("dialog", { name: "Print preview" });
  await expect(preview.getByRole("region", { name: "Shopping list" })).toBeVisible();

  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  await expect(preview.getByRole("button", { name: "Close" })).toBeHidden();
  await expect(page.getByRole("tab", { name: "BOM" })).toBeHidden();
  const sheets = preview.getByRole("region");
  expect(await sheets.count()).toBeGreaterThan(3);
  await expect(sheets.first()).toBeVisible();
  const look = await sheets.first().evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, height: el.getBoundingClientRect().height };
  });
  expect(look.bg).toBe("rgb(255, 255, 255)");
  // 296 mm at 96 dpi.
  expect(Math.round(look.height)).toBe(Math.round((296 / 25.4) * 96));
});
