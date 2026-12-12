import { expect, test } from "@playwright/test";
import { newSampleProject, setWetRoomsIp44 } from "./helpers.ts";

test("a Warning's object carries an amber marker in 3D; its row frames it; clearing the Warning removes the marker", async ({
  page,
}) => {
  await newSampleProject(page, { with3d: true });
  await page.waitForFunction(() => window.__wirepath?.view3d() != null);
  // The sample's IP Warnings (#274) carry device markers too: fix them first.
  await setWetRoomsIp44(page);
  const markers = () =>
    page.evaluate(() =>
      window
        .__wirepath!.view3d()!
        .objects()
        .filter((o) => o.kind === "warning-marker")
        .map((o) => o.name),
    );
  expect(await markers()).toEqual([]);

  // Unmark every Eave face: "Roof has no eaves" appears, on the top Level's roof.
  const eaves = await page.evaluate(() =>
    window.__wirepath!.plan()!.levels[0]!.roof!.eaveWallFaceIds!.slice(),
  );
  for (const faceId of eaves) {
    await page.evaluate(
      (id) => window.__wirepath!.edit({ type: "setEaveFace", faceId: id, eave: false }),
      faceId,
    );
  }
  await expect.poll(markers).toHaveLength(1);
  expect((await markers())[0]).toContain("warning-marker:roof-no-eaves:");

  // A ceiling device moved outside every room: its row selects it and frames it in 3D.
  const light = await page.evaluate(
    () => window.__wirepath!.plan()!.devices.find((d) => d.mount === "ceiling")!.id,
  );
  await page.evaluate(
    (id) =>
      window.__wirepath!.edit({
        type: "updateDevice",
        deviceId: id,
        changes: { position: { x: 12000, y: 12000 } },
      }),
    light,
  );
  await expect.poll(markers).toContain(`warning-marker:device-outside-room:${light}`);
  const before = await page.evaluate(() => window.__wirepath!.view3d()!.camera());
  await page.getByRole("button", { name: /^Warnings \(\d+\)$/ }).click();
  await page.getByRole("button", { name: /Device outside any room/ }).click();
  await expect
    .poll(async () =>
      JSON.stringify((await page.evaluate(() => window.__wirepath!.view3d()!.camera())).target),
    )
    .not.toBe(JSON.stringify(before.target));

  // Marking an Eave face again clears the Warning, and the marker goes.
  await page.evaluate(
    (id) => window.__wirepath!.edit({ type: "setEaveFace", faceId: id, eave: true }),
    eaves[0]!,
  );
  await expect.poll(async () => (await markers()).filter((n) => n.includes("roof-no-eaves"))).toEqual([]);
});
