import { expect, test, type Page } from "@playwright/test";

/*
 * PROTOTYPE (throwaway, branch prototype/3d-view): the measurement for the map ticket
 * "Prototype: 3D rebuild performance on the traced houses". Not a check.
 *
 *   PERF=1 E2E_PREVIEW=1 pnpm e2e prototype-3d-perf
 *
 * For each house and strategy it opens variant D (2D and 3D split), then:
 *   orbit  turns the 3D camera every frame for 3 s;
 *   device drags a wall device along its face for 2 s, one preview per frame (as a fast mouse does);
 *   face   drags a Wall face for 2 s, one preview per frame (the moveFace preview the Select tool sends).
 * It prints the frame intervals (median, p95, worst), the rebuilds during the drag, and draw calls.
 */
test.skip(process.env.PERF !== "1", "a measurement; run with PERF=1");
test.use({
  viewport: { width: 1600, height: 1000 },
  // GPU=1 asks Chromium for the Mac's GPU (Metal) instead of SwiftShader, the software renderer.
  ...(process.env.GPU === "1" && { launchOptions: { args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] } }),
});
test.describe.configure({ timeout: 600_000 });

const HOUSES = (process.env.HOUSES ?? "sample,fp01,fp02,fp03").split(",");
const STRATEGIES = (process.env.STRATEGIES ?? "full/live,full/live/hoisted,parts/live/hoisted,parts/throttle/hoisted").split(",");

const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return { median: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), max: +(s.at(-1) ?? 0).toFixed(1) };
};

/** Runs `step(k)` once per animation frame for `ms`, returns the frame intervals. */
async function frames(page: Page, kind: "orbit" | "device" | "face", ms: number) {
  return page.evaluate(
    async ({ kind, ms }) => {
      type P = { devices: { id: string; mount: string; offsetMm: number }[]; walls: { faceIds: string[] }[] };
      const w = (window as unknown as { __proto3d: any }).__proto3d;
      const store = w.sessionStore;
      const base = store.getState().plan as P;
      const device = base.devices.find((d) => d.mount === "wall");
      const paired = base.walls.filter((x) => x.faceIds.length === 2);
      const face = paired[Math.floor(paired.length / 2)]!.faceIds[0]!;
      const before = w.hook.builds.length;
      if (kind !== "orbit") store.getState().beginGesture();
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
          if (kind === "orbit") w.hook.controls.rotate(0.01, 0, false);
          else if (kind === "device" && device)
            store.getState().previewPlan(w.applyEdit(base, { type: "updateDevice", deviceId: device.id, changes: { offsetMm: device.offsetMm + (k % 40) * 10 } }));
          else store.getState().previewPlan(w.applyEdit(base, { type: "moveFace", faceId: face, distanceMm: 5 + (k % 40) * 5, preview: true }));
          if (now - t0 < ms) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      let commitMs = 0;
      if (kind !== "orbit") {
        const c0 = performance.now();
        store.getState().endGesture();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        commitMs = performance.now() - c0;
      }
      const builds = w.hook.builds.slice(before);
      return { gaps: gaps.slice(1), builds, commitMs, calls: w.hook.calls, triangles: w.hook.triangles, geometries: w.hook.geometries };
    },
    { kind, ms },
  );
}

test("3D rebuild performance", async ({ page }) => {
  const rows: string[] = [];
  let renderer = "";
  for (const house of HOUSES)
    for (const s of STRATEGIES) {
      const [rebuild, gesture, roof = "naive"] = s.split("/");
      await page.goto(`/?house=${house}&variant=D&rebuild=${rebuild}&gesture=${gesture}&roof=${roof}`);
      await expect(page.locator("canvas")).toBeVisible();
      await page.waitForFunction(() => (window as any).__proto3d?.hook.controls != null);
      await page.waitForTimeout(800);
      if (!renderer)
        renderer = await page.evaluate(() => {
          const gl = document.querySelector("canvas")!.getContext("webgl2")!;
          const ext = gl.getExtension("WEBGL_debug_renderer_info");
          return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        });
      for (const kind of ["orbit", "device", "face"] as const) {
        if (kind === "orbit" && s !== STRATEGIES[0]) continue; // orbit does not depend on the strategy
        const r = await frames(page, kind, kind === "orbit" ? 3000 : 2000);
        const f = stats(r.gaps);
        const b = stats(r.builds.map((x: { total: number }) => x.total));
        const parts = r.builds.at(-1);
        const phases = parts ? Object.entries(parts.phases as Record<string, number>).filter(([, v]) => v >= 0.5).map(([k, v]) => `${k}=${v.toFixed(1)}`).join(" ") : "";
        rows.push(
          [house, kind === "orbit" ? "-" : s, kind, `fps≈${(1000 / f.median).toFixed(0)}`, `frame med ${f.median} p95 ${f.p95} max ${f.max}`,
            kind === "orbit" ? `calls ${r.calls} tris ${r.triangles} geos ${r.geometries}` : `builds ${r.builds.length} med ${b.median} max ${b.max} (last: ${parts?.built ?? 0} built/${parts?.reused ?? 0} reused; ${phases}) commit ${r.commitMs.toFixed(0)} ms`,
          ].join(" | "),
        );
      }
    }
  console.log(`renderer: ${renderer}\n` + rows.join("\n"));
});

test("parts + hoisted roof draws the same scene as a full rebuild", async ({ page }, testInfo) => {
  for (const house of HOUSES) {
    const shots: Buffer[] = [];
    for (const q of ["rebuild=full&roof=naive", "rebuild=parts&gesture=roof&roof=hoisted"]) {
      await page.goto(`/?house=${house}&variant=D&${q}`);
      await page.waitForFunction(() => (window as any).__proto3d?.hook.controls != null);
      // Drag a Wall face there and back, so the cached scene is the one after edits, not the first build.
      if (q.includes("parts"))
        await page.evaluate(() => {
          const w = (window as any).__proto3d;
          const st = w.sessionStore.getState();
          const base = st.plan;
          const face = base.walls.filter((x: any) => x.faceIds.length === 2)[0].faceIds[0];
          st.beginGesture();
          for (const d of [100, 200, 300]) w.sessionStore.getState().previewPlan(w.applyEdit(base, { type: "moveFace", faceId: face, distanceMm: d, preview: true }));
          w.sessionStore.getState().previewPlan(base);
          w.sessionStore.getState().cancelGesture();
        });
      await page.waitForTimeout(1500);
      const shot = await page.locator("canvas").screenshot({ path: testInfo.outputPath(`${house}-${q.slice(8, 13)}.png`) });
      shots.push(shot);
    }
    console.log(`${house}: identical=${shots[0]!.equals(shots[1]!)}`);
  }
});
