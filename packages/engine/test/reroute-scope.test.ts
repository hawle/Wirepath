import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProject,
  rerouteScope,
  route,
  type Edit,
  type Plan,
  type RoutingResult,
} from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Which cables an edit re-routes (PRD #172 "Incremental re-route"): a cable is affected when it is
 * new or its ends changed, or when its path, or its two ends' bounding box plus 1 m, overlaps the
 * edit's dirty region (old ∪ new footprint of everything the edit touched, attic areas included).
 * Some edits route everything again instead.
 */

const rect = (x0: number, x1: number, y0: number, y1: number) => [
  { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
  { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
  { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
  { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
];
const rectangle = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/**
 * One long room, x 0..20000, y 0..6000, Wall zones `vertical` (so cables between its ends run
 * through the attic, at the plane 2950). Faces: wall-face-1 top (0,0)→(20000,0), wall-face-2 right
 * (20000,0)→(20000,6000), wall-face-3 bottom (20000,6000)→(0,6000), wall-face-4 left
 * (0,6000)→(0,0). The board (device-1) is on the left Wall at y 3000. A cooktop (device-2) on the
 * top Wall at x 2000, an oven (device-3) on the right Wall at y 3000 and another (device-4) on the
 * bottom Wall at x 2000 each get a direct cable.
 */
let hall: Plan;
let hallRoutes: RoutingResult;

beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  let h = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  h = applyEdit(h, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0, 20000, 0, 6000), ...rect(-300, 20300, -300, 6300)],
  });
  h = applyEdit(h, { type: "addRoom", levelId: "level-1", point: { x: 5000, y: 3000 }, name: "Hall" });
  h = applyEdit(h, { type: "setPreferences", preferences: { wallZoneDefault: "vertical" } });
  h = onFace(h, "wall-face-4", 3000, "board");
  h = onFace(h, "wall-face-1", 2000, "cooktop");
  h = onFace(h, "wall-face-2", 3000, "oven");
  h = onFace(h, "wall-face-3", 18000, "oven");
  const routes = route(buildRoutingInput(h));
  hall = deepFreeze(applyEdit(h, { type: "setRoutes", routes: routes.routes, segments: routes.segments }));
  hallRoutes = routes;
});

function onFace(plan: Plan, wallFaceId: string, offsetMm: number, deviceType = "socket") {
  return applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });
}
const directTo = (plan: Plan, device: string) => {
  const cable = plan.cables.find((c) => c.kind === "direct" && c.from === "device-1" && c.to === device);
  if (cable === undefined) throw new Error(`no direct cable to ${device}`);
  return cable.id;
};
const scopeOf = (before: Plan, after: Plan) =>
  rerouteScope(buildRoutingInput(before), buildRoutingInput(after), before);
const after = (plan: Plan, ...edits: Edit[]) => edits.reduce(applyEdit, plan);
const keepOut = (polygon: { x: number; y: number }[]): Edit => ({
  type: "addAtticArea",
  levelId: "level-1",
  kind: "keep-out",
  polygon,
});

describe("rerouteScope: the affected cables", () => {
  it("affects nothing when nothing the router reads changed", () => {
    const renamed = after(hall, { type: "setProjectName", name: "Other" });
    expect(scopeOf(hall, renamed)).toEqual({ kind: "incremental", affected: [] });
  });

  it("affects a cable whose path crosses a new attic area, and not one far from it", () => {
    // The oven's cable crosses the room at y ≈ 3000 in the attic; the cooktop's stays by the board.
    const plan = after(hall, keepOut(rectangle(9000, 2000, 11000, 4000)));
    expect(scopeOf(hall, plan)).toEqual({ kind: "incremental", affected: [directTo(hall, "device-3")] });
  });

  it("affects a cable whose ends' box plus 1 m overlaps the area, though its path does not", () => {
    // The oven's ends span y 3000; plus 1 m is y 2000..4000. A Keep-out at y 3900..4200 lies in
    // that band but off the straight run along y 3000. One at y 4200..4500 is past it.
    const near = after(hall, keepOut(rectangle(9000, 3900, 11000, 4200)));
    expect(scopeOf(hall, near)).toEqual({ kind: "incremental", affected: [directTo(hall, "device-3")] });
    const far = after(hall, keepOut(rectangle(9000, 4200, 11000, 4500)));
    expect(scopeOf(hall, far)).toEqual({ kind: "incremental", affected: [] });
  });

  it("uses the old footprint too: removing or moving an area affects the cables near where it was", () => {
    const withArea = after(hall, keepOut(rectangle(9000, 4200, 11000, 4500)));
    const areaId = withArea.atticAreas[0]!.id;
    // Moved onto the oven's run: the new footprint affects it.
    const moved = after(withArea, {
      type: "updateAtticArea",
      areaId,
      changes: { polygon: rectangle(9000, 2500, 11000, 3500) },
    });
    expect(scopeOf(withArea, moved)).toEqual({
      kind: "incremental",
      affected: [directTo(hall, "device-3")],
    });
    // Removed again: the old footprint affects it.
    const removed = after(moved, { type: "deleteAtticArea", areaId });
    expect(scopeOf(moved, removed)).toEqual({
      kind: "incremental",
      affected: [directTo(hall, "device-3")],
    });
  });

  it("keeps the others' Routes when a cable is removed: only its end's place is dirty", () => {
    // Every cable here leaves the board by the same Drop, so a removed cable's path is no part of
    // the dirty region (it would affect them all); its kept neighbours' paths still fit.
    const plan = after(hall, { type: "deleteDevices", deviceIds: ["device-4"] });
    expect(scopeOf(hall, plan)).toEqual({ kind: "incremental", affected: [] });
  });

  it("affects a cable whose end moved, and a new cable", () => {
    const moved = after(hall, { type: "updateDevice", deviceId: "device-2", changes: { offsetMm: 2500 } });
    expect(scopeOf(hall, moved)).toEqual({ kind: "incremental", affected: [directTo(hall, "device-2")] });

    // A dishwasher beside the oven: its new cable, and the oven's (its ends' box holds the new device).
    const added = onFace(hall, "wall-face-2", 3600, "dishwasher");
    const scope = scopeOf(hall, added);
    expect(scope).toEqual({
      kind: "incremental",
      affected: [directTo(added, "device-3"), directTo(added, "device-5")].sort(),
    });
  });
});

describe("rerouteScope: a full route instead", () => {
  it("when the weights change", () => {
    const plan = after(hall, {
      type: "setPreferences",
      preferences: {
        routingWeights: {
          ...hall.preferences.routingWeights,
          attic: { ...hall.preferences.routingWeights.attic, drillPoint: 999 },
        },
      },
    });
    expect(scopeOf(hall, plan)).toEqual({ kind: "full", reason: "weights" });
  });

  it("when the Wall-zone default changes", () => {
    const plan = after(hall, { type: "setPreferences", preferences: { wallZoneDefault: "vertical+upper" } });
    expect(scopeOf(hall, plan)).toEqual({ kind: "full", reason: "wall-zone-default" });
  });

  it("when a Level is added or removed", () => {
    const plan = after(hall, {
      type: "addLevel",
      level: { name: "First floor", elevationMm: 3000, ceilingHeightMm: 2500 },
    });
    expect(scopeOf(hall, plan)).toEqual({ kind: "full", reason: "levels" });
    expect(scopeOf(plan, hall)).toEqual({ kind: "full", reason: "levels" });
  });

  it("when the cable plane height changes", () => {
    const plan = after(hall, {
      type: "updateLevel",
      levelId: "level-1",
      changes: { atticCablePlaneMm: 3100 },
    });
    expect(scopeOf(hall, plan)).toEqual({ kind: "full", reason: "cable-plane" });
  });

  it("when more than half the cables are affected", () => {
    // Over the whole attic: every cable's path crosses it.
    const plan = after(hall, keepOut(rectangle(500, 500, 19500, 5500)));
    expect(scopeOf(hall, plan)).toEqual({ kind: "full", reason: "most-cables" });
  });
});

describe("rerouteScope with route(): incremental runs", () => {
  it("keeps the unaffected Routes exactly and gives the same result for the same edit", () => {
    const plan = after(hall, keepOut(rectangle(9000, 2000, 11000, 4000)));
    const scope = scopeOf(hall, plan);
    if (scope.kind !== "incremental") throw new Error("expected an incremental scope");
    const input = buildRoutingInput(plan);
    const result = route(input, plan, scope.affected);
    const cooktop = directTo(hall, "device-2");
    expect(result.routes.find((r) => r.cableId === cooktop)).toEqual(
      hallRoutes.routes.find((r) => r.cableId === cooktop),
    );
    // The oven now goes round the Keep-out.
    const oven = result.routes.find((r) => r.cableId === directTo(hall, "device-3"))!;
    const path = result.segments.filter((s) => oven.segmentIds.includes(s.id)).flatMap((s) => s.path);
    expect(path.some((p) => p.y < 2000 || p.y > 4000)).toBe(true);
    expect(route(buildRoutingInput(plan), plan, scope.affected)).toEqual(result);
  });
});

/*
 * The four Milestone 4 houses (#193): an everyday edit re-routes only a few cables, the same way
 * every time. The PRD's incremental budget is 100 ms, asserted on the sample house (the acceptance
 * criterion; about 40 ms locally). The others assert a looser CI-safe bound, since fp-02's long
 * board cables cost up to about 110 ms locally (see the PR).
 */
const BUDGET_MS: Record<string, number> = { sample: 100, fp01: 300, fp02: 300, fp03: 300 };
const fixture = (house: string) => new URL(`./fixtures/m4/${house}-plan.json`, import.meta.url);
const load = (house: string): Plan =>
  deepFreeze(parseAnyPlan(JSON.parse(readFileSync(fixture(house), "utf8"))).plan);

describe("rerouteScope on the four houses", () => {
  for (const house of ["sample", "fp01", "fp02", "fp03"]) {
    it(`${house}: moving a socket and adding a Keep-out re-route a few cables, within budget`, () => {
      const unrouted = load(house);
      const full = route(buildRoutingInput(unrouted));
      const routed = applyEdit(unrouted, { type: "setRoutes", routes: full.routes, segments: full.segments });
      const socket = [...routed.devices]
        .filter(
          (d): d is Extract<Plan["devices"][number], { offsetMm: number }> =>
            d.mount === "wall" && d.type === "socket",
        )
        .sort((a, b) => (a.id < b.id ? -1 : 1))[0]!;
      const level = routed.atticAreas[0]!.levelId;
      const area = routed.atticAreas.find((a) => a.kind === "keep-out")!.polygon;
      const shift = (n: number) => area.map((p) => ({ x: p.x + n, y: p.y }));
      const edits: Edit[] = [
        { type: "updateDevice", deviceId: socket.id, changes: { offsetMm: socket.offsetMm + 300 } },
        { type: "addAtticArea", levelId: level, kind: "keep-out", polygon: shift(1500) },
      ];
      const before = buildRoutingInput(routed);
      for (const edit of edits) {
        const plan = applyEdit(routed, edit);
        const input = buildRoutingInput(plan);
        const run = () => {
          const scope = rerouteScope(before, input, routed);
          if (scope.kind !== "incremental") throw new Error(`${edit.type}: a full route (${scope.reason})`);
          return { scope, result: route(input, plan, scope.affected) };
        };
        const { scope, result } = run();
        expect(scope.affected.length).toBeGreaterThan(0);
        expect(result.summary.noRouteCount).toBe(0);
        // The same previous Routes and the same edit give the same result.
        expect(run().result).toEqual(result);
        // Timed warm, as in the Worker after its first run: the fastest of three.
        const times = [0, 1, 2].map(() => {
          const started = performance.now();
          run();
          return performance.now() - started;
        });
        const ms = Math.min(...times);
        expect(ms).toBeLessThan(BUDGET_MS[house]!);
      }
    }, 20_000);
  }
});
