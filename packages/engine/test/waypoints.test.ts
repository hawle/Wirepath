import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProject,
  derive,
  EditError,
  keepOutAt,
  route,
  waypointSlot,
  type Plan,
  type RoutingResult,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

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
const onFace = (plan: Plan, wallFaceId: string, offsetMm: number, deviceType: string) =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });

/** Saves a full routing result into the Plan, as the app does after an edit. */
function routed(plan: Plan): { plan: Plan; result: RoutingResult } {
  const result = route(buildRoutingInput(plan));
  return {
    plan: applyEdit(plan, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs }),
    result,
  };
}

/**
 * The router tests' long hall: one room x 0..10000, y 0..6000, vertical Wall zones only, so the
 * board (0,3000) reaches the cooktop (device-2, 10000,2500) and the oven (device-3, 10000,3500)
 * through the attic (cable plane 2950). Routed.
 */
let hall: Plan;
let cooktop: string;
let oven: string;
const PLANE = 2950;

beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  let h = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  h = applyEdit(h, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0, 10000, 0, 6000), ...rect(-300, 10300, -300, 6300)],
  });
  h = applyEdit(h, { type: "addRoom", levelId: "level-1", point: { x: 5000, y: 3000 }, name: "Hall" });
  h = applyEdit(h, { type: "setPreferences", preferences: { wallZoneDefault: "vertical" } });
  h = onFace(h, "wall-face-4", 3000, "board");
  h = onFace(h, "wall-face-2", 2500, "cooktop");
  h = onFace(h, "wall-face-2", 3500, "oven");
  hall = deepFreeze(routed(h).plan);
  cooktop = hall.cables.find((c) => c.to === "device-2")!.id;
  oven = hall.cables.find((c) => c.to === "device-3")!.id;
}, 20_000);

const routeOf = (plan: Plan, cableId: string) => plan.routes.find((r) => r.cableId === cableId)!;
const atticPoints = (result: RoutingResult, cableId: string) => {
  const r = result.routes.find((x) => x.cableId === cableId)!;
  return result.routeLegs.filter((s) => s.kind === "attic" && s.routeId === r.id).flatMap((s) => s.path);
};

describe("addWaypoints: pinning a run", () => {
  it("gives each dragged cable its own Waypoint at the drop point, snapped to 100 mm, and lists it on its Route", () => {
    const plan = applyEdit(hall, {
      type: "addWaypoints",
      cableIds: [cooktop, oven],
      position: { x: 5040, y: 5460, z: PLANE },
    });
    expect(plan.waypoints).toEqual([
      { id: "waypoint-1", cableId: cooktop, position: { x: 5000, y: 5500, z: PLANE } },
      { id: "waypoint-2", cableId: oven, position: { x: 5000, y: 5500, z: PLANE } },
    ]);
    expect(routeOf(plan, cooktop).waypointIds).toEqual(["waypoint-1"]);
    expect(routeOf(plan, oven).waypointIds).toEqual(["waypoint-2"]);
    const { result } = routed(plan);
    expect(atticPoints(result, cooktop)).toContainEqual({ x: 5000, y: 5500, z: PLANE });
    expect(atticPoints(result, oven)).toContainEqual({ x: 5000, y: 5500, z: PLANE });
  });

  it("puts the new Waypoint where it was grabbed along the route, between the cable's other Waypoints", () => {
    const one = routed(
      applyEdit(hall, {
        type: "addWaypoints",
        cableIds: [cooktop],
        position: { x: 7000, y: 5500, z: PLANE },
      }),
    ).plan;
    // Grabbed nearer the board than waypoint-1: it goes first.
    const path = one.routeLegs.filter((s) => s.routeId === routeOf(one, cooktop).id).flatMap((s) => s.path);
    const early = path.find((p) => p.z === PLANE)!;
    expect(waypointSlot(one, cooktop, early)).toBe(0);
    const two = applyEdit(one, {
      type: "addWaypoints",
      cableIds: [cooktop],
      position: { x: 2000, y: 500, z: PLANE },
      grabbedAt: early,
    });
    expect(routeOf(two, cooktop).waypointIds).toEqual(["waypoint-2", "waypoint-1"]);
    // Grabbed past it: after.
    expect(waypointSlot(one, cooktop, { x: 10000, y: 2500, z: PLANE })).toBe(1);
  });

  it("puts a wall-zone Waypoint on the nearest Wall face of the Level, then on the lattice", () => {
    const plan = applyEdit(hall, {
      type: "addWaypoints",
      cableIds: [cooktop],
      position: { x: 9870, y: 1040, z: 2400 },
    });
    expect(plan.waypoints[0]!.position).toEqual({ x: 10000, y: 1000, z: 2400 });
  });

  it("refuses a cable the Plan does not have", () => {
    expect(() =>
      applyEdit(hall, {
        type: "addWaypoints",
        cableIds: ["cable:nothing"],
        position: { x: 0, y: 0, z: PLANE },
      }),
    ).toThrow(EditError);
  });
});

describe("moveWaypoints and removeWaypoints", () => {
  let locked: Plan;
  beforeAll(() => {
    locked = applyEdit(hall, {
      type: "addWaypoints",
      cableIds: [cooktop, oven],
      position: { x: 5000, y: 5500, z: PLANE },
    });
  });

  it("moves every Waypoint at a spot together, snapped to 100 mm", () => {
    const plan = applyEdit(locked, {
      type: "moveWaypoints",
      waypointIds: ["waypoint-1", "waypoint-2"],
      position: { x: 6020, y: 480, z: PLANE },
    });
    expect(plan.waypoints.map((w) => w.position)).toEqual([
      { x: 6000, y: 500, z: PLANE },
      { x: 6000, y: 500, z: PLANE },
    ]);
    expect(atticPoints(routed(plan).result, oven)).toContainEqual({ x: 6000, y: 500, z: PLANE });
  });

  it("removes Waypoints and takes them off their Routes", () => {
    const plan = applyEdit(locked, { type: "removeWaypoints", waypointIds: ["waypoint-1"] });
    expect(plan.waypoints.map((w) => w.id)).toEqual(["waypoint-2"]);
    expect(routeOf(plan, cooktop).waypointIds).toEqual([]);
    expect(routeOf(plan, oven).waypointIds).toEqual(["waypoint-2"]);
    expect(atticPoints(routed(plan).result, cooktop)).not.toContainEqual({ x: 5000, y: 5500, z: PLANE });
  });

  it("refuses a Waypoint the Plan does not have", () => {
    expect(() => applyEdit(locked, { type: "removeWaypoints", waypointIds: ["waypoint-9"] })).toThrow(
      EditError,
    );
    expect(() =>
      applyEdit(locked, {
        type: "moveWaypoints",
        waypointIds: ["waypoint-9"],
        position: { x: 0, y: 0, z: 0 },
      }),
    ).toThrow(EditError);
  });
});

describe("Waypoint Warnings", () => {
  it("raises Waypoint has no cable for a Waypoint whose cable is gone, and clears once it is deleted", () => {
    const locked = applyEdit(hall, {
      type: "addWaypoints",
      cableIds: [cooktop],
      position: { x: 5000, y: 5500, z: PLANE },
    });
    const orphaned = applyEdit(locked, { type: "deleteDevices", deviceIds: ["device-2"] });
    expect(orphaned.waypoints.map((w) => w.id)).toEqual(["waypoint-1"]);
    expect(derive(orphaned).warnings.filter((w) => w.ruleId === "waypoint-has-no-cable")).toEqual([
      {
        ruleId: "waypoint-has-no-cable",
        severity: "warning",
        objectIds: ["waypoint-1"],
        message: "Waypoint has no cable",
        suggestedFix: [
          {
            id: "delete-waypoints",
            label: "Delete Waypoint",
            params: { count: 1 },
            edit: { type: "removeWaypoints", waypointIds: ["waypoint-1"] },
          },
        ],
      },
    ]);
    const [fix] = derive(orphaned).warnings.find((w) => w.ruleId === "waypoint-has-no-cable")!.suggestedFix!;
    const fixed = applyEdit(orphaned, fix!.edit);
    expect(derive(fixed).warnings.some((w) => w.ruleId === "waypoint-has-no-cable")).toBe(false);
  });

  it("raises Route through keep-out for the cable with a Waypoint in a Keep-out area, and clears when it moves out", () => {
    const area = applyEdit(hall, {
      type: "addAtticArea",
      levelId: "level-1",
      kind: "keep-out",
      polygon: rectangle(4000, 4000, 6000, 6000),
    });
    const inside = applyEdit(area, {
      type: "addWaypoints",
      cableIds: [cooktop],
      position: { x: 5000, y: 5000, z: PLANE },
    });
    expect(keepOutAt(inside, { x: 5000, y: 5000, z: PLANE })).toBe("attic-area-1");
    expect(keepOutAt(inside, { x: 5000, y: 3000, z: PLANE })).toBeNull();
    expect(keepOutAt(inside, { x: 5000, y: 5000, z: 2400 })).toBeNull();
    const result = route(buildRoutingInput(inside));
    expect(result.warnings.filter((w) => w.ruleId === "route-through-keep-out")).toEqual([
      {
        ruleId: "route-through-keep-out",
        severity: "warning",
        objectIds: [cooktop, "waypoint-1"],
        message: "Route through keep-out",
        suggestedFix: [
          {
            id: "delete-waypoints",
            label: "Delete Waypoint",
            params: { count: 1 },
            edit: { type: "removeWaypoints", waypointIds: ["waypoint-1"] },
          },
        ],
      },
    ]);
    const out = applyEdit(inside, {
      type: "moveWaypoints",
      waypointIds: ["waypoint-1"],
      position: { x: 5000, y: 3000, z: PLANE },
    });
    expect(route(buildRoutingInput(out)).warnings.some((w) => w.ruleId === "route-through-keep-out")).toBe(
      false,
    );
  });
});
