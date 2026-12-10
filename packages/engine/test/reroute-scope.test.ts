import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  compareIds,
  createProject,
  createRoutingCache,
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
  hall = deepFreeze(applyEdit(h, { type: "setRoutes", routes: routes.routes, routeLegs: routes.routeLegs }));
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

  it("when an attic area setting changes (#314)", () => {
    const weights = hall.preferences.routingWeights;
    for (const change of [{ outsideAreas: "keep-out" as const }, { allowCrossings: false }]) {
      const plan = after(hall, {
        type: "setPreferences",
        preferences: { routingWeights: { ...weights, attic: { ...weights.attic, ...change } } },
      });
      expect(scopeOf(hall, plan)).toEqual({ kind: "full", reason: "weights" });
    }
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
    const path = result.routeLegs.filter((s) => oven.legIds.includes(s.id)).flatMap((s) => s.path);
    expect(path.some((p) => p.y < 2000 || p.y > 4000)).toBe(true);
    expect(route(buildRoutingInput(plan), plan, scope.affected)).toEqual(result);
  });
});

/*
 * The four Milestone 4 houses (#193): everyday edits re-route only a few cables, the same way every
 * time, and a routing cache (as the Worker keeps one) never changes a result. The PRD's
 * incremental budget is 100 ms (sample house and fp-01): asserted only on a quiet local run
 * (`PERF=1`, not on CI). Otherwise a loose guard (300 ms; 600 ms for fp-02, whose box move takes ~300 ms on CI) catches real regressions without timing
 * flakes. Measured timings are in PR #210.
 */
const PERF = process.env.PERF === "1" && process.env.CI === undefined;
const BUDGET_MS: Record<string, number> = PERF
  ? { sample: 100, fp01: 100, fp02: 300, fp03: 300 }
  : { sample: 300, fp01: 300, fp02: 600, fp03: 300 };
const HOUSE_TEST = { timeout: 60_000, retry: 2 };
const fixture = (house: string) => new URL(`./fixtures/m4/${house}-plan.json`, import.meta.url);
const load = (house: string): Plan =>
  deepFreeze(parseAnyPlan(JSON.parse(readFileSync(fixture(house), "utf8"))).plan);
type WallDevice = Extract<Plan["devices"][number], { offsetMm: number }>;

/** A wall device moved `mm` along its Wall face, or back the other way when that would leave the face. */
function moveAlong(plan: Plan, device: WallDevice, mm: number): Plan {
  const to = (offsetMm: number) =>
    applyEdit(plan, { type: "updateDevice", deviceId: device.id, changes: { offsetMm } });
  try {
    return to(device.offsetMm + mm);
  } catch {
    return to(device.offsetMm - mm);
  }
}

/** Three everyday edits: a socket moved 30 cm, a box moved 30 cm, a Waypoint added on a run. */
function everydayEdits(routed: Plan): { name: string; plan: Plan }[] {
  const socket = routed.devices
    .filter((d): d is WallDevice => d.type === "socket" && "offsetMm" in d)
    .sort((a, b) => compareIds(a.id, b.id))[0]!;
  const box = [...routed.boxes].sort((a, b) => compareIds(a.id, b.id))[0]!;
  // The middle point of the first attic Route leg's path, by id.
  const attic = [...routed.routeLegs]
    .filter((x) => x.kind === "attic")
    .sort((a, b) => compareIds(a.id, b.id))[0]!;
  const cableId = routed.routes.find((r) => r.id === attic.routeId)!.cableId;
  const at = attic.path[Math.floor(attic.path.length / 2)]!;
  return [
    {
      name: "move a socket",
      plan: moveAlong(routed, socket, 300),
    },
    {
      // No edit moves a box yet (drag and pin, #190): the moved box as plain Plan data.
      name: "move a box",
      plan: {
        ...routed,
        boxes: routed.boxes.map((b) =>
          b === box ? { ...b, position: { ...b.position, x: b.position.x + 300 } } : b,
        ),
      },
    },
    {
      // Likewise a Waypoint, on the cable's own run.
      name: "add a Waypoint",
      plan: {
        ...routed,
        waypoints: [...routed.waypoints, { id: "waypoint-900", cableId, position: { ...at } }],
      },
    },
  ];
}

describe("rerouteScope on the four houses", () => {
  for (const house of ["sample", "fp01", "fp02", "fp03"]) {
    it(
      `${house}: everyday edits re-route a few cables within budget, the same with or without a cache`,
      HOUSE_TEST,
      () => {
        const unrouted = load(house);
        const full = route(buildRoutingInput(unrouted));
        const routed = applyEdit(unrouted, {
          type: "setRoutes",
          routes: full.routes,
          routeLegs: full.routeLegs,
        });
        const before = buildRoutingInput(routed);
        for (const { name, plan } of everydayEdits(routed)) {
          const input = buildRoutingInput(plan);
          const scope = rerouteScope(before, input, routed);
          if (scope.kind !== "incremental") throw new Error(`${name}: a full route (${scope.reason})`);
          expect(scope.affected.length).toBeGreaterThan(0);
          const result = route(input, plan, scope.affected);
          expect(result.summary.noRouteCount).toBe(0);
          // The same previous Routes and the same edit give the same result.
          expect(route(input, plan, scope.affected)).toEqual(result);

          // The Worker's case: a cache warmed by the run before (the full route of the Plan edited).
          const warm = () => {
            const cache = createRoutingCache();
            route(before, routed, [], cache);
            return cache;
          };
          expect(route(input, plan, scope.affected, warm())).toEqual(result);
          const times = [0, 1, 2].map(() => {
            const cache = warm();
            const started = performance.now();
            rerouteScope(before, input, routed);
            route(input, plan, scope.affected, cache);
            return performance.now() - started;
          });
          expect(Math.min(...times), name).toBeLessThan(BUDGET_MS[house]!);
        }
      },
    );
  }

  it("gives the same results with one cache across a run of edits as with none", () => {
    const unrouted = load("fp02");
    const cache = createRoutingCache();
    let plan = unrouted;
    let input = buildRoutingInput(plan);
    let previous: RoutingResult | undefined;
    const steps: Plan[] = [];
    const first = route(input);
    plan = applyEdit(plan, { type: "setRoutes", routes: first.routes, routeLegs: first.routeLegs });
    for (const { plan: edited } of everydayEdits(plan)) steps.push(edited, plan);
    for (const step of steps) {
      const next = buildRoutingInput(step);
      const scope = rerouteScope(input, next, plan);
      const affected = scope.kind === "incremental" ? scope.affected : undefined;
      previous = route(next, affected === undefined ? undefined : step, affected, cache);
      expect(previous).toEqual(route(next, affected === undefined ? undefined : step, affected));
      input = next;
      plan = applyEdit(step, { type: "setRoutes", routes: previous.routes, routeLegs: previous.routeLegs });
    }
  }, 60_000);
});
