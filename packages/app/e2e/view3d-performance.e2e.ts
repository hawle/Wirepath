import { test, type Page } from "@playwright/test";
import { HOUSE_NAMES, openHouse, type House } from "./helpers.ts";

/*
 * The 3D target (PRD #129, #140): about 60 fps orbiting, and while dragging a device or a Wall
 * face, on the four houses (the sample house and the fp-01, fp-02, fp-03 traces). A measurement,
 * not a pass/fail check, so it is skipped unless asked for:
 *
 *   PERF=1 E2E_PREVIEW=1 pnpm e2e view3d-performance
 *
 * E2E_PREVIEW=1 measures a production build (see drag-performance.e2e.ts). GPU=1 asks Chromium for
 * the Mac's GPU (Metal) instead of SwiftShader, the software renderer headless Chromium uses by
 * default: frame times only mean something on a real GPU. HOUSES=sample,fp01 picks houses.
 *
 * Per house, with 2D and 3D split, it measures for a few seconds each:
 *   orbit   the 3D camera turns every frame;
 *   device  a wall device slides along its face, one drag preview per frame (a fast mouse);
 *   face    a Wall face moves, one moveFace preview per frame (as the Select tool sends them).
 * It prints the frame intervals (median, p95, worst), the scene builds during the drag (time,
 * parts built and reused, roof rebuilds), the time to commit, and draw calls and geometries.
 *
 * The fp houses are opened from plans dumped from their trace specs (see `openHouse`).
 */
test.skip(process.env.PERF !== "1", "a measurement; run with PERF=1");
test.use({
  viewport: { width: 1600, height: 1000 },
  ...(process.env.GPU === "1" && {
    launchOptions: { args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] },
  }),
});
test.describe.configure({ timeout: 600_000 });

const HOUSES = (process.env.HOUSES ?? HOUSE_NAMES.join(",")).split(",") as House[];

const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return { median: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), max: +(s.at(-1) ?? 0).toFixed(1) };
};

type Kind = "orbit" | "device" | "face";

/** Runs one step per animation frame for `ms`; returns the frame intervals and what was built. */
function frames(page: Page, kind: Kind, ms: number) {
  return page.evaluate(
    async ({ kind, ms }) => {
      const hook = window.__wirepath!;
      const view = hook.view3d()!;
      const controls = view.three.controls as { rotate(a: number, p: number, animate: boolean): void };
      const base = hook.plan()!;
      const device = base.devices.find((d) => d.mount === "wall");
      const paired = base.walls.filter((w) => w.faceIds.length === 2);
      const face = paired[Math.floor(paired.length / 2)]!.faceIds[0]!;
      const before = view.builds().length;
      const geometriesBefore = view.renderer().geometries;
      if (kind !== "orbit") hook.gesture.begin();
      const gaps: number[] = [];
      let last = performance.now();
      const t0 = last;
      let k = 0;
      await new Promise<void>((done) => {
        const tick = () => {
          const now = performance.now();
          gaps.push(now - last);
          last = now;
          k++;
          if (kind === "orbit") controls.rotate(0.01, 0, false);
          else if (kind === "device" && device !== undefined && device.mount !== "ceiling")
            hook.gesture.preview({
              type: "updateDevice",
              deviceId: device.id,
              changes: { offsetMm: device.offsetMm + (k % 40) * 10 },
            });
          else
            hook.gesture.preview({
              type: "moveFace",
              faceId: face,
              distanceMm: 5 + (k % 40) * 5,
              preview: true,
            });
          if (now - t0 < ms) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      let commitMs = 0;
      if (kind !== "orbit") {
        const c0 = performance.now();
        hook.gesture.cancel();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        commitMs = performance.now() - c0;
      }
      const r = view.renderer();
      return {
        gaps: gaps.slice(1),
        builds: view.builds().slice(before),
        commitMs,
        calls: r.calls,
        triangles: r.triangles,
        geometries: [geometriesBefore, r.geometries],
        renderer: r.name,
      };
    },
    { kind, ms },
  );
}

test("3D performance on the four houses", async ({ page }) => {
  const rows: string[] = [];
  let renderer = "";
  for (const house of HOUSES) {
    await openHouse(page, house);
    await page.waitForTimeout(800);
    for (const kind of ["orbit", "device", "face"] as const) {
      const r = await frames(page, kind, kind === "orbit" ? 3000 : 2000);
      renderer ||= r.renderer;
      const f = stats(r.gaps);
      const b = stats(r.builds.map((x) => x.ms));
      const last = r.builds.at(-2); // the last preview (the cancel's build comes after it)
      rows.push(
        [
          house,
          kind,
          `fps≈${(1000 / f.median).toFixed(0)}`,
          `frame med ${f.median} p95 ${f.p95} max ${f.max} ms`,
          kind === "orbit"
            ? `calls ${r.calls} tris ${r.triangles} geometries ${r.geometries[1]}`
            : `builds ${r.builds.length} med ${b.median} max ${b.max} ms ` +
              `(last: ${last?.built ?? 0} built / ${last?.reused ?? 0} reused; ` +
              `roof ${r.builds.filter((x) => x.roof).length}x) commit ${r.commitMs.toFixed(0)} ms ` +
              `geometries ${r.geometries[0]}→${r.geometries[1]}`,
        ].join(" | "),
      );
    }
  }
  console.log(`renderer: ${renderer}\n${rows.join("\n")}`);
});
