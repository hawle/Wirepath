import { expect, test, type Page } from "@playwright/test";
import { applyEdit, derive, type Edit, type Plan } from "@wirepath/engine";
import { openStartScreen, openInspector } from "./helpers.ts";

/*
 * The drawing target (PRD #46): about 1,000 faces over a 10k px image at 60 fps while dragging.
 * A measurement, not a pass/fail check, so it is skipped unless asked for:
 *
 *   PERF=1 E2E_PREVIEW=1 pnpm e2e drag-performance
 *
 * E2E_PREVIEW=1 runs it on a production build; without it, on the dev server, React's development
 * build makes every frame several times slower than a user would see. PERF_IMAGE=0 leaves the
 * image out and PERF_PROFILE=1 prints the functions that took the most time.
 *
 * It builds the plan through edits (no JSON files): an empty project, a 10,000 x 7,700 px image
 * drawn in the browser and calibrated in the UI, then 130 boxes of paired Walls (1,040 faces)
 * with a room in each. It drags a corner and a face with the Select tool, sending pointer moves
 * at a 125 Hz mouse's rate without waiting for the page, and reports the frames drawn meanwhile:
 * their intervals and how many showed a new preview per second. It also times the engine's part
 * of one preview frame (the edit alone, as the drag runs it) and of the committed edit (with
 * `derive`), in Node.
 */

test.skip(process.env.PERF !== "1", "a measurement; run with PERF=1");
test.use({ viewport: { width: 1600, height: 1000 } });

const IMAGE = { width: 10_000, height: 7_700 };
/** The boxes: inner faces 3 x 3 m, Walls 20 cm, 4.6 m apart (so neighbours never pair). */
const GRID = { columns: 13, rows: 10, size: 3000, wall: 200, pitch: 4600 };

type Pt = { x: number; y: number };

const round = (n: number) => Math.round(n * 10) / 10;

/** A JPEG of a busy floor plan, drawn in the browser: dark lines on white, every 100 px. */
async function bigImage(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async ({ width, height }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, width, height);
    g.fillStyle = "#555";
    for (let x = 0; x < width; x += 100) g.fillRect(x, 0, 4, height);
    for (let y = 0; y < height; y += 100) g.fillRect(0, y, width, 4);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.8));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  }, IMAGE);
  return Buffer.from(base64, "base64");
}

/** The screen point of a plan point, from the plan group's matrix, and the scale (px per mm). */
const screenOf = (page: Page, p: Pt) =>
  page.evaluate((p) => {
    const svg = document.querySelector('svg[role="img"][aria-label$=" plan"]')!;
    const m = /matrix\(([^)]+)\)/
      .exec(svg.querySelector(":scope > g")!.getAttribute("transform")!)![1]!
      .split(/[ ,]+/)
      .map(Number);
    const box = svg.getBoundingClientRect();
    return { x: box.left + p.x * m[0]! + m[4]!, y: box.top + p.y * m[3]! + m[5]!, scale: m[0]! };
  }, p);

const planOf = (page: Page) => page.evaluate(() => window.__wirepath!.plan()!);

interface Frames {
  /** Frames drawn from the first preview to the last, and the intervals between them. */
  frames: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  /** Frames that showed a new preview, per second of dragging: how smoothly the drawing follows. */
  updatesPerSecond: number;
  /** Pointer moves the page handled (Chrome merges the moves that come faster than its frames). */
  moves: number;
  /** Frames over 50 ms (Long Animation Frames), split into script and style, layout and paint. */
  longFrames: string[];
}

type FrameWindow = {
  __frames: { t: number; changed: boolean }[];
  __rec: boolean;
  __moves: number;
  __loaf: { duration: number; script: number; render: number; layout: number }[];
};

/**
 * Press at `from`, then send `steps` moves of (dx, dy) every 8 ms without waiting for the page,
 * recording every frame meanwhile with whether the Plan on screen changed since the last one.
 */
async function dragFrames(page: Page, from: Pt, dx: number, dy: number, steps: number): Promise<Frames> {
  const cdp = await page.context().newCDPSession(page);
  const profiling = process.env.PERF_PROFILE === "1";
  if (profiling) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.evaluate(() => {
    const w = window as unknown as FrameWindow;
    w.__frames = [];
    w.__rec = true;
    w.__moves = 0;
    document.addEventListener("pointermove", () => w.__moves++, { capture: true });
    w.__loaf = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as {
        duration: number;
        startTime: number;
        renderStart: number;
        styleAndLayoutStart: number;
      }[]) {
        w.__loaf.push({
          duration: e.duration,
          script: (e.renderStart || e.startTime + e.duration) - e.startTime,
          render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0,
          layout: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0,
        });
      }
    }).observe({ type: "long-animation-frame", buffered: false });
    let last = window.__wirepath!.plan();
    const tick = (t: number) => {
      const now = window.__wirepath!.plan();
      w.__frames.push({ t, changed: now !== last });
      last = now;
      if (w.__rec) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const sent: Promise<unknown>[] = [];
  for (let i = 1; i <= steps; i++) {
    sent.push(
      cdp.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: from.x + dx * i,
        y: from.y + dy * i,
        button: "left",
        buttons: 1,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
  await Promise.all(sent);
  const { frames, moves, loaf } = await page.evaluate(async () => {
    const w = window as unknown as FrameWindow;
    await new Promise((resolve) => setTimeout(resolve, 150));
    w.__rec = false;
    return { frames: w.__frames, moves: w.__moves, loaf: w.__loaf };
  });
  await page.mouse.up();
  if (profiling) {
    // The functions that took the most time themselves, for finding the heavy part.
    const { profile } = (await cdp.send("Profiler.stop")) as {
      profile: {
        nodes: {
          id: number;
          callFrame: { functionName: string; url: string; lineNumber: number };
          hitCount?: number;
        }[];
        samples: number[];
        timeDeltas: number[];
      };
    };
    const self = new Map<string, number>();
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, i) => {
      const f = byId.get(id)!.callFrame;
      const name = `${f.functionName || "(anonymous)"} ${f.url.split("/").slice(-2).join("/").split("?")[0]}:${f.lineNumber + 1}`;
      self.set(name, (self.get(name) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
    });
    const top = [...self.entries()].sort((x, y) => y[1] - x[1]).slice(0, 30);
    console.log(top.map(([name, ms]) => `${ms.toFixed(1).padStart(8)} ms  ${name}`).join("\n"));
  }
  await cdp.detach();

  const first = frames.findIndex((f) => f.changed);
  const last = frames.length - 1 - [...frames].reverse().findIndex((f) => f.changed);
  const during = frames.slice(first, last + 1);
  const intervals = during
    .slice(1)
    .map((f, i) => f.t - during[i]!.t)
    .sort((a, b) => a - b);
  const at = (q: number) => intervals[Math.min(intervals.length - 1, Math.floor(q * intervals.length))]!;
  const seconds = (during.at(-1)!.t - during[0]!.t) / 1000;
  return {
    frames: during.length,
    medianMs: round(at(0.5)),
    p95Ms: round(at(0.95)),
    maxMs: round(intervals.at(-1)!),
    updatesPerSecond: round(during.filter((f) => f.changed).length / seconds),
    moves,
    longFrames: loaf.map(
      (l) => `${round(l.duration)} (script ${round(l.script)}, style+layout+paint ${round(l.layout)})`,
    ),
  };
}

/** The median time of `run` in ms, over 15 runs after 3 warm-up runs. */
function medianMs(run: () => void): number {
  const times: number[] = [];
  for (let i = 0; i < 18; i++) {
    const start = performance.now();
    run();
    if (i >= 3) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return round(times[Math.floor(times.length / 2)]!);
}

/** The engine's share: a preview frame is the edit alone; a commit adds `derive` (the Warnings). */
const engine = (plan: Plan, preview: Edit, commit: Edit) => ({
  previewEditMs: medianMs(() => applyEdit(plan, preview)),
  commitEditAndDeriveMs: medianMs(() => derive(applyEdit(plan, commit))),
});

test("drag a corner and a face over 1,000 faces and a 10k px image", async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  await openStartScreen(page);
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("menuitem", { name: "Empty" }).click();
  await expect(page.getByRole("navigation", { name: "Tools" })).toBeVisible();
  await openInspector(page);

  // The image, calibrated in the UI: its whole width (drawn 10 m wide until calibrated) is 60 m.
  // PERF_IMAGE=0 leaves it out, to tell the image's share of the cost from the plan's.
  if (process.env.PERF_IMAGE !== "0") {
    await page
      .getByLabel("Floor plan image")
      .first()
      .setInputFiles({ name: "big.jpg", mimeType: "image/jpeg", buffer: await bigImage(page) });
    await expect(page.getByLabel("A to B is")).toBeVisible();
    const a = await screenOf(page, { x: 0, y: 5000 });
    const b = await screenOf(page, { x: 10_000, y: 5000 });
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    await page.getByLabel("A to B is").fill("60m");
    await page.getByLabel("A to B is").press("Enter");
    await page.getByRole("button", { name: "Done" }).click();
  }

  // The boxes over the image, and a room in each, as edits through the test hook.
  const built = await page.evaluate((grid) => {
    const hook = window.__wirepath!;
    const plan = hook.plan()!;
    const levelId = plan.levels[0]!.id;
    const origin = plan.underlays[0]?.offset ?? { x: 0, y: 0 };
    const ring = (x0: number, y0: number, x1: number, y1: number) => [
      { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
      { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
      { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
      { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
    ];
    const faces = [];
    const centres = [];
    for (let c = 0; c < grid.columns; c++)
      for (let r = 0; r < grid.rows; r++) {
        const x = Math.round(origin.x) + 1000 + c * grid.pitch;
        const y = Math.round(origin.y) + 1000 + r * grid.pitch;
        faces.push(...ring(x, y, x + grid.size, y + grid.size));
        faces.push(
          ...ring(x - grid.wall, y - grid.wall, x + grid.size + grid.wall, y + grid.size + grid.wall),
        );
        centres.push({ x: x + grid.size / 2, y: y + grid.size / 2 });
      }
    let start = performance.now();
    hook.edit({ type: "addWallFaces", levelId, faces });
    const facesMs = performance.now() - start;
    start = performance.now();
    hook.edit({
      type: "batch",
      edits: centres.map((point, i) => ({ type: "addRoom", levelId, point, name: `Room ${i + 1}` })),
    });
    return { facesMs, roomsMs: performance.now() - start, levelId };
  }, GRID);
  const plan = await planOf(page);
  expect(plan.wallFaces).toHaveLength(GRID.columns * GRID.rows * 8);
  expect(plan.walls.filter((w) => w.faceIds.length === 2)).toHaveLength(GRID.columns * GRID.rows * 4);
  expect(plan.spaces.filter((s) => s.kind === "room")).toHaveLength(GRID.columns * GRID.rows);

  // The middle box's inner top face and its corner, at about 0.1 px per mm (a box is 300 px).
  const face = plan.wallFaces[8 * (Math.floor(GRID.columns / 2) * GRID.rows + Math.floor(GRID.rows / 2))]!;
  const corner: Pt = face.a;
  await page.getByRole("button", { name: "Fit the plan" }).click();
  for (let i = 0; i < 12; i++) {
    const at = await screenOf(page, corner);
    if (at.scale >= 0.09) break;
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, -200);
  }
  await page.keyboard.press("v");
  await page.screenshot({ path: testInfo.outputPath("perf-plan.png") });

  const report: Record<string, unknown> = {
    faces: plan.wallFaces.length,
    walls: plan.walls.length,
    rooms: GRID.columns * GRID.rows,
    image: `${IMAGE.width} x ${IMAGE.height} px`,
    pxPerMm: round((await screenOf(page, corner)).scale * 1000) / 1000,
    setupMs: { addWallFaces: round(built.facesMs), addRooms: round(built.roomsMs) },
  };

  // A corner drag: the box's inner corner, 120 moves of (2, 1) px.
  report.cornerDrag = await dragFrames(page, await screenOf(page, corner), 2, 1, 120);
  expect((await planOf(page)).wallFaces.some((f) => f.a.x === corner.x && f.a.y === corner.y)).toBe(false);
  const to = { x: corner.x + 1600, y: corner.y + 800 };
  report.cornerEngine = engine(
    plan,
    { type: "movePoint", levelId: built.levelId, from: corner, to, preview: true },
    { type: "movePoint", levelId: built.levelId, from: corner, to },
  );
  await page.keyboard.press("ControlOrMeta+z");

  // A face drag: select the face a quarter along, then drag its midpoint handle down 120 moves of 2 px.
  const quarter = await screenOf(page, { x: face.a.x + (face.b.x - face.a.x) / 4, y: face.a.y });
  await page.mouse.click(quarter.x, quarter.y);
  const handle = page.locator(`[data-face-handle="${face.id}"]`);
  await expect(handle).toBeVisible();
  const h = (await handle.boundingBox())!;
  report.faceDrag = await dragFrames(page, { x: h.x + h.width / 2, y: h.y + h.height / 2 }, 0, 2, 120);
  expect((await planOf(page)).wallFaces.find((f) => f.id === face.id)!.a.y).toBeGreaterThan(face.a.y);
  report.faceEngine = engine(
    plan,
    { type: "moveFace", faceId: face.id, distanceMm: 400, preview: true },
    { type: "moveFace", faceId: face.id, distanceMm: 400 },
  );

  const json = JSON.stringify(report, null, 2);
  console.log(json);
  await testInfo.attach("drag-performance.json", { body: json, contentType: "application/json" });
});
