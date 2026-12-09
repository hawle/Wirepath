import { expect, type Page, type TestInfo } from "@playwright/test";
import { buildRoutingInput, rerouteScope, route, type Plan } from "@wirepath/engine";
import { planOf, tool, warningsOf } from "./m4Trace.ts";
import { openInspector, routed } from "./helpers.ts";
import type { RoutingTestState } from "../src/testHook.ts";

/*
 * The Milestone 4 acceptance test (#194, PRD #172 "Acceptance test"), run on top of each house's
 * trace (the `*-m4.e2e.ts` specs): the traced house keeps the proposed topology, then gets four
 * hand edits through the UI (an extra Circuit with devices dragged onto it, a changed switch link,
 * a placed box, a dragged Waypoint), and must then pass:
 * - every cable routed, with no No route found and no Route through keep-out;
 * - identical routes on a second run;
 * - no main-thread task over 100 ms while routing;
 * - a full route under 3 s;
 * - Warnings equal to the house's exact expected list.
 * The sample house and fp-03 also move one device (only the affected cables re-route, Undo restores
 * the old routes) and Re-optimize (a total no longer than before; Discard keeps the old routes).
 */

declare global {
  interface Window {
    __longTasks?: { start: number; ms: number }[];
    /** Each routing run seen on a frame: from the first frame it was running to the first it was not. */
    __routingRuns?: { from: number; to?: number }[];
  }
}

/** What one house's acceptance run does by hand, from its `*M4House.ts` table. */
export interface M4HandEdits {
  /** The extra Circuit: its name, and the room whose sockets are dragged onto its card. */
  readonly circuit: { readonly name: string; readonly socketsFrom: string };
  /** The changed switch link: these two rooms' switches each turn on both rooms' ceiling lights. */
  readonly switchLink: { readonly rooms: readonly [string, string] };
  /** The placed box: in this room, or `"Outdoor"` beside the outdoor light. */
  readonly box: { readonly in: string };
  /** The sample house and fp-03: the ceiling light that is moved, by its room. */
  readonly moveLightIn?: string;
}

/**
 * Records every main-thread long task, and every routing run (Re-optimize too) as frames see it,
 * from the page's start; call before the page opens. A run is noticed on the first frame after the
 * edit's task, and ends on the first frame after its result is folded in.
 */
export async function watchLongTasks(page: Page) {
  await page.addInitScript(() => {
    window.__longTasks = [];
    window.__routingRuns = [];
    // [DEBUG-ci] when each message is posted to a Worker: inside the task that posts it.
    (window as unknown as { __posts: number[] }).__posts = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      (window as unknown as { __posts: number[] }).__posts.push(performance.now());
      return (post as (...a: unknown[]) => void).apply(this, args);
    } as typeof post;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        window.__longTasks!.push({ start: entry.startTime, ms: entry.duration });
    }).observe({ type: "longtask", buffered: true });
    const frame = () => {
      const r = window.__wirepath?.routing();
      // A Re-optimize run is routing too.
      const running = r !== undefined && (r.running || r.optimizing);
      const runs = window.__routingRuns!;
      const open = runs.at(-1)?.to === undefined ? runs.at(-1) : undefined;
      if (running && open === undefined) runs.push({ from: performance.now() });
      if (!running && open !== undefined) open.to = performance.now();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

const now = (page: Page) => page.evaluate(() => performance.now());

/** A task this soon after the frame that first sees a run belongs to the edit that started it. */
const EDIT_FRAME_MS = 20;

/**
 * Wait until routing settles and give the longest main-thread task while routing, over every run
 * that started after `since` (taken before the action, so every run the action starts counts).
 * The edit's own work is left out, which routing does not add to: its task, and the paint and
 * effects of its frame (the first task within `EDIT_FRAME_MS` of the frame that sees the run).
 * The result's fold-in and its frame count (up to a frame after the run ends).
 */
async function routedAfter(page: Page, since: number) {
  await routed(page);
  // The frame that closes the last run.
  await page.waitForFunction(
    () => window.__routingRuns!.at(-1)?.to !== undefined || window.__routingRuns!.length === 0,
  );
  await page.waitForTimeout(100);
  return page.evaluate(
    ({ since, editFrameMs }) => {
      const tasks = window.__longTasks!;
      let longest = 0;
      for (const run of window.__routingRuns!.filter((r) => r.from > since)) {
        const during = tasks.filter((t) => t.start >= run.from - 1 && t.start <= run.to! + 50);
        const editFrame = during.find((t) => t.start <= run.from + editFrameMs);
        for (const t of during) if (t !== editFrame) longest = Math.max(longest, t.ms);
      }
      return longest;
    },
    { since, editFrameMs: EDIT_FRAME_MS },
  );
}

const roomId = (plan: Plan, name: string) => {
  const room = plan.spaces.find((s) => s.name === name);
  if (room === undefined) throw new Error(`no room ${name}`);
  return room.id;
};
const deviceIn = (plan: Plan, room: string, type: string) => {
  const id = roomId(plan, room);
  const device = plan.devices.find((d) => d.spaceId === id && d.type === type);
  if (device === undefined) throw new Error(`no ${type} in ${room}`);
  return device;
};

/** The screen point of a plan point (mm), on the active Level's plan. */
async function screenOf(page: Page, mm: { x: number; y: number }) {
  return page.evaluate((mm) => {
    const svg = document.querySelector('svg[role="img"][aria-label$=" plan"]')!;
    const m = /matrix\(([^)]+)\)/
      .exec(svg.querySelector(":scope > g")!.getAttribute("transform")!)![1]!
      .split(/[ ,]+/)
      .map(Number);
    const box = svg.getBoundingClientRect();
    return { x: box.left + mm.x * m[0]! + m[4]!, y: box.top + mm.y * m[3]! + m[5]! };
  }, mm);
}

async function dragOnScreen(page: Page, from: { x: number; y: number }, by: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (by.x * i) / 6, from.y + (by.y * i) / 6);
  await page.mouse.up();
}

/* ---------- The four hand edits ---------- */

/**
 * Runs the UI step that commits an edit, then waits for the routing it starts and records the
 * longest main-thread task meanwhile. Only that step is timed: the UI steps around it (opening a
 * dialog, switching tabs) are not routing.
 */
type Commit = (step: () => Promise<unknown>) => Promise<void>;

/** Circuits tab: New circuit (Sockets), then drag the room's sockets onto its card, one by one. */
async function extraCircuit(page: Page, edit: M4HandEdits["circuit"], commit: Commit) {
  await page.getByRole("tab", { name: "Circuits" }).click();
  await page.getByRole("button", { name: "New circuit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Circuit name" }).fill(edit.name);
  await commit(() => dialog.getByRole("button", { name: "Create circuit" }).click());
  await expect(dialog).toBeHidden();
  const card = page.getByRole("article", { name: new RegExp(edit.name) });
  await expect(card).toBeVisible();
  const plan = await planOf(page);
  const sockets = plan.devices.filter(
    (d) => d.spaceId === roomId(plan, edit.socketsFrom) && d.type === "socket",
  );
  expect(sockets.length).toBeGreaterThan(0);
  for (let i = 0; i < sockets.length; i++) {
    const socket = page
      .getByRole("article")
      .filter({ hasNot: page.getByText(edit.name, { exact: true }) })
      .getByRole("listitem", { name: edit.socketsFrom, exact: true })
      .getByRole("img", { name: "Socket", exact: true })
      .first();
    await commit(() => socket.dragTo(card));
    await expect
      .poll(async () => {
        const p = await planOf(page);
        return p.circuits.find((c) => c.name === edit.name)?.deviceIds.length ?? 0;
      })
      .toBe(i + 1);
  }
  await page.getByRole("tab", { name: "Plan" }).click();
}

/**
 * The lights Circuit's edit dialog → Switch links: two rooms whose lights share a Circuit become
 * one two-way output, each room's switch ticked for the other room's light too. (Ticking only one
 * way would take the other room's light off its own switch: a light a pinned output controls is
 * the user's, so that switch would control no light.)
 */
async function changeSwitchLink(page: Page, edit: M4HandEdits["switchLink"], commit: Commit) {
  const plan = await planOf(page);
  const [a, b] = edit.rooms;
  const lights = [deviceIn(plan, a, "light-ceiling").id, deviceIn(plan, b, "light-ceiling").id];
  const switches = [deviceIn(plan, a, "switch").id, deviceIn(plan, b, "switch").id];
  const circuit = plan.circuits.find((c) => lights.every((id) => c.deviceIds.includes(id)));
  if (circuit === undefined) throw new Error(`the ${a} and ${b} lights share no Circuit`);
  await page.getByRole("tab", { name: "Circuits" }).click();
  await page.getByRole("button", { name: new RegExp(`^Edit ${circuit.label} `) }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Switch links" }).click();
  await dialog.getByRole("checkbox", { name: `${a} switch turns on ${b} ceiling light` }).click();
  await dialog.getByRole("checkbox", { name: `${b} switch turns on ${a} ceiling light` }).click();
  await commit(() => dialog.getByRole("button", { name: "Save" }).click());
  await expect(dialog).toBeHidden();
  await page.getByRole("tab", { name: "Plan" }).click();
  const output = (await planOf(page)).switchedOutputs.find((o) => o.lightIds.includes(lights[0]!))!;
  expect([...output.lightIds].sort()).toEqual([...lights].sort());
  expect(output.switches.map((x) => x.deviceId).sort()).toEqual([...switches].sort());
}

const inside = (polygon: readonly { x: number; y: number }[], p: { x: number; y: number }) => {
  let isIn = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) isIn = !isIn;
  }
  return isIn;
};

/** The Box tool (B): a click in the middle of the room, or outdoors 20 cm out beside the outdoor light. */
async function placeBox(page: Page, edit: M4HandEdits["box"], commit: Commit) {
  const plan = await planOf(page);
  let at: { x: number; y: number };
  let spaceId: string;
  if (edit.in === "Outdoor") {
    const light = plan.devices.find((d) => d.type === "light-wall")!;
    spaceId = light.spaceId;
    const rooms = plan.spaces.flatMap((s) => (s.kind === "room" ? [s] : []));
    if (!("wallFaceId" in light)) throw new Error("the outdoor light is on no Wall face");
    const face = plan.wallFaces.find((f) => f.id === light.wallFaceId)!;
    const t = light.offsetMm / Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
    const p = { x: face.a.x + (face.b.x - face.a.x) * t, y: face.a.y + (face.b.y - face.a.y) * t };
    // 20 cm out from the outer face (within the Box tool's snap), on the side no room is on.
    const l = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y);
    const n = { x: (-(face.b.y - face.a.y) / l) * 200, y: ((face.b.x - face.a.x) / l) * 200 };
    const outward = [n, { x: -n.x, y: -n.y }].find(
      (o) => !rooms.some((r) => inside(r.polygon.outline, { x: p.x + o.x, y: p.y + o.y })),
    )!;
    at = { x: p.x + outward.x, y: p.y + outward.y };
  } else {
    spaceId = roomId(plan, edit.in);
    const room = plan.spaces.find((s) => s.id === spaceId);
    if (room?.kind !== "room") throw new Error(`${edit.in} is no room`);
    const xs = room.polygon.outline.map((q) => q.x);
    const ys = room.polygon.outline.map((q) => q.y);
    at = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    expect(inside(room.polygon.outline, at)).toBe(true);
  }
  await page.keyboard.press("b");
  await expect(page.getByRole("button", { name: "Box", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const s = await screenOf(page, at);
  await page.mouse.move(s.x, s.y, { steps: 3 });
  await commit(async () => {
    await page.mouse.down();
    await page.mouse.up();
  });
  // One box per cross-section the Space's Circuits use (cross-sections are kept apart).
  const placed = async () => (await planOf(page)).boxes.filter((b) => /^box-\d+$/.test(b.id));
  await expect.poll(async () => (await placed()).length).toBeGreaterThan(0);
  expect(new Set((await placed()).map((b) => b.spaceId))).toEqual(new Set([spaceId]));
  await page.keyboard.press("Escape");
  await tool(page, "Select");
}

/** Pick the longest attic run on the plan and drag its ⊕ handle: each of its cables gets a Waypoint. */
async function dragWaypoint(page: Page, commit: Commit) {
  await openInspector(page);
  const plan = await planOf(page);
  const runs: { length: number; a: { x: number; y: number }; b: { x: number; y: number } }[] = [];
  for (const s of plan.segments) {
    if (s.kind !== "attic") continue;
    for (let i = 1; i < s.path.length; i++) {
      const [a, b] = [s.path[i - 1]!, s.path[i]!];
      runs.push({ length: Math.hypot(b.x - a.x, b.y - a.y), a, b });
    }
  }
  runs.sort((p, q) => q.length - p.length);
  // A run's middle can lie over an Opening or a device, which the click would pick instead: try
  // along the longest runs until the Inspector shows an Attic run.
  const heading = page
    .getByRole("complementary", { name: "Inspector" })
    .getByRole("heading", { name: "Attic run" });
  let picked = false;
  for (const run of runs.slice(0, 6)) {
    for (const f of [0.5, 0.35, 0.65]) {
      const at = await screenOf(page, {
        x: run.a.x + (run.b.x - run.a.x) * f,
        y: run.a.y + (run.b.y - run.a.y) * f,
      });
      await page.mouse.click(at.x, at.y);
      picked = await heading.isVisible();
      if (picked) break;
      await page.keyboard.press("Escape");
    }
    if (picked) break;
  }
  expect(picked).toBe(true);
  const handle = (await page.locator("[data-pin-layer] [data-run-handle]").first().boundingBox())!;
  const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await commit(() => dragOnScreen(page, from, { x: 30, y: 30 }));
  await expect(page.locator("[data-pin-toast]")).toContainText(/Pinned \d+ cables?/);
  expect((await planOf(page)).waypoints.length).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
}

/* ---------- The pass criteria ---------- */

const routingState = (page: Page): Promise<RoutingTestState> =>
  page.evaluate(() => window.__wirepath!.routing());

/** Each cable's route as its paths, so two Plans' routes compare whatever their Segment ids. */
const pathsByCable = (plan: Plan) => {
  const segments = new Map(plan.segments.map((s) => [s.id, s]));
  return new Map(
    plan.routes.map((r) => [
      r.cableId,
      JSON.stringify({
        w: r.waypointIds,
        s: r.segmentIds.map((id) => [segments.get(id)?.kind, segments.get(id)?.path]),
      }),
    ]),
  );
};
const routesOf = (plan: Plan) => JSON.stringify({ routes: plan.routes, segments: plan.segments });

/**
 * Re-optimize: a full route in the Worker. Returns how long it took (ms, click to outcome), the
 * longest main-thread task meanwhile, and the proposal (null for "No better routes found.").
 */
async function reoptimize(page: Page) {
  const since = await now(page);
  await page.getByRole("button", { name: /Re-optimize/ }).click();
  await page.waitForFunction(
    () => {
      const r = window.__wirepath!.routing();
      return !r.optimizing && (r.proposal !== null || r.noBetter);
    },
    null,
    { polling: 16, timeout: 30_000 },
  );
  const ms = (await now(page)) - since;
  const longest = await routedAfter(page, since);
  const state = await routingState(page);
  if (state.proposal === null) await expect(page.getByText("No better routes found.")).toBeVisible();
  else await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
  return { ms, longest, proposal: state.proposal, current: state.result! };
}

/** Every Warning on screen: the plan's (`warningsOf`) and the routing result's, sorted. */
const allWarnings = (plan: Plan, state: RoutingTestState) =>
  [...warningsOf(plan), ...state.result!.warnings.map((w) => `${w.ruleId}: ${w.message}`)].sort();

/**
 * The hand edits, then the pass criteria. Returns the finished plan (to save as the engine fixture);
 * the measurements go into the test's annotations.
 */
export async function acceptance(
  page: Page,
  testInfo: TestInfo,
  edits: M4HandEdits,
  expectedWarnings: readonly string[],
): Promise<Plan> {
  const longest: Record<string, number> = {};
  const timed =
    (name: string): Commit =>
    async (step) => {
      await routed(page);
      const since = await now(page);
      await step();
      longest[name] = Math.max(longest[name] ?? 0, await routedAfter(page, since));
      // [DEBUG-ci]
      const info = await page.evaluate((since) => ({
        tasks: window.__longTasks!.filter((t) => t.start > since - 50).map((t) => [Math.round(t.start), Math.round(t.ms)]),
        runs: window.__routingRuns!.filter((r) => r.from > since).map((r) => [Math.round(r.from), Math.round(r.to ?? -1)]),
        posts: (window as unknown as { __posts: number[] }).__posts.filter((t) => t > since).map(Math.round),
      }), since);
      console.log(`[DEBUG-ci] ${testInfo.title.slice(0, 5)} ${name}: counted ${Math.round(longest[name]!)} since ${Math.round(since)} runs ${JSON.stringify(info.runs)} posts ${JSON.stringify(info.posts)} tasks ${JSON.stringify(info.tasks)}`);
    };
  await tool(page, "Select");
  // E2E_CPU_THROTTLE=4 slows the main thread down as a slower CI machine would (as routes-2d does).
  const throttle = Number(process.env.E2E_CPU_THROTTLE ?? 1);
  if (throttle > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  }

  await extraCircuit(page, edits.circuit, timed("circuit"));
  await changeSwitchLink(page, edits.switchLink, timed("switch link"));
  await placeBox(page, edits.box, timed("box"));
  await dragWaypoint(page, timed("waypoint"));
  const edited = await planOf(page);
  expect(edited.circuits.find((c) => c.name === edits.circuit.name)!.user).toBe(true);

  if (edits.moveLightIn !== undefined) {
    // Moving one device re-routes only the cables the edit touched; Undo puts the old routes back.
    const before = await planOf(page);
    const light = deviceIn(before, edits.moveLightIn, "light-ceiling");
    if (!("position" in light)) throw new Error("a ceiling light has a position");
    const at = await screenOf(page, light.position);
    const since = await now(page);
    await dragOnScreen(page, at, { x: 25, y: 20 });
    longest["move device"] = await routedAfter(page, since);
    const after = await planOf(page);
    expect(after.devices.find((d) => d.id === light.id)).not.toEqual(light);
    const scope = rerouteScope(buildRoutingInput(before), buildRoutingInput(after), before);
    expect(scope.kind).toBe("incremental");
    const affected = new Set(scope.kind === "incremental" ? scope.affected : []);
    expect(affected.size).toBeGreaterThan(0);
    expect(affected.size).toBeLessThan(after.cables.length);
    const [oldPaths, newPaths] = [pathsByCable(before), pathsByCable(after)];
    const changed = after.cables.map((c) => c.id).filter((id) => oldPaths.get(id) !== newPaths.get(id));
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.filter((id) => !affected.has(id))).toEqual([]);
    testInfo.annotations.push({
      type: "move device",
      description: `${changed.length} of ${affected.size} affected cables re-routed, of ${after.cables.length}`,
    });
    await page.keyboard.press("ControlOrMeta+z");
    await routed(page);
    expect(routesOf(await planOf(page))).toBe(routesOf(before));

    // Re-optimize: a total no longer than before; Discard keeps the old routes.
    const run = await reoptimize(page);
    longest["re-optimize"] = run.longest;
    if (run.proposal !== null) {
      expect(run.proposal.summary.totalLengthMm).toBeLessThanOrEqual(run.current.summary.totalLengthMm);
      await page.getByRole("button", { name: "Discard" }).click();
      await expect(page.getByRole("button", { name: "Accept" })).toHaveCount(0);
    }
    expect(routesOf(await planOf(page))).toBe(routesOf(before));
  }

  // A full route (Re-optimize) under 3 s; its routes become the plan's when they are cheaper.
  const full = await reoptimize(page);
  longest["full route"] = full.longest;
  if (full.proposal !== null) {
    await page.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByRole("button", { name: "Accept" })).toHaveCount(0);
  }
  expect(full.ms).toBeLessThan(3000);
  // A second full route finds nothing cheaper: it is the same route.
  const second = await reoptimize(page);
  longest["second run"] = second.longest;
  expect(second.proposal).toBeNull();

  const plan = await planOf(page);
  const state = await routingState(page);
  // Every cable routed: no No route found, no Route through keep-out.
  expect(plan.routes.map((r) => r.cableId).sort()).toEqual(plan.cables.map((c) => c.id).sort());
  expect(state.result!.summary.noRouteCount).toBe(0);
  const rules = state.result!.warnings.map((w) => w.ruleId);
  expect(rules).not.toContain("no-route-found");
  expect(rules).not.toContain("route-through-keep-out");
  // Identical routes on a second run: the router, run twice more on the finished plan, gives the
  // plan's routes (when the plan holds a full route) and the same result both times.
  const again = route(buildRoutingInput(plan));
  expect(route(buildRoutingInput(plan))).toEqual(again);
  if (full.proposal !== null)
    expect(JSON.stringify({ routes: again.routes, segments: again.segments })).toBe(routesOf(plan));
  // No main-thread task over 100 ms while routing.
  const { totalLengthMm, trunkLengthMm, drillPointCount } = state.result!.summary;
  const measured = {
    fullRouteMs: Math.round(full.ms),
    secondRunMs: Math.round(second.ms),
    longestTaskMs: Object.fromEntries(Object.entries(longest).map(([k, v]) => [k, Math.round(v)])),
    totalLengthMm,
    trunkLengthMm,
    drillPointCount,
    cables: plan.cables.length,
  };
  testInfo.annotations.push({ type: "acceptance", description: JSON.stringify(measured) });
  console.log(testInfo.title, JSON.stringify(measured));
  for (const ms of Object.values(longest)) expect(ms).toBeLessThan(100);
  // The house's exact Warnings.
  expect(allWarnings(plan, state)).toEqual(expectedWarnings);
  return plan;
}
