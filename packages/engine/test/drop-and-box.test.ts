import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  EditError,
  route,
  type Plan,
  type RoutingResult,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Drag Drops, Drill points and Room junction boxes (PRD #172 stories 45 and 46): a moved Drop is
 * a ceiling Waypoint tied to one end of its cable; a moved box is locked, and Unlock lets it
 * follow the proposal again.
 */

const rect = (x0: number, x1: number, y0: number, y1: number) => [
  { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
  { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
  { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
  { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
];
const onFace = (plan: Plan, wallFaceId: string, offsetMm: number, deviceType: string) =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });

function routed(plan: Plan): { plan: Plan; result: RoutingResult } {
  const result = route(buildRoutingInput(plan));
  return {
    plan: applyEdit(plan, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs }),
    result,
  };
}

/**
 * One room x 0..10000, y 0..6000 (ceiling 2700, cable plane 2950, upper zone 2400): the board on
 * the west face (0,3000), a cooktop on the east face (10000,2500) on its own direct cable, and a
 * socket (10000,1000) fed from the room's box on the south face (5000,0). Routed.
 */
let hall: Plan;
let cooktop: string;
let feeder: string;
const BOX = "box:space-2:room-junction:2.5";
const CEILING = 2700;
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
  h = onFace(h, "wall-face-4", 3000, "board");
  h = onFace(h, "wall-face-2", 2500, "cooktop");
  h = onFace(h, "wall-face-2", 1000, "socket");
  hall = deepFreeze(routed(h).plan);
  cooktop = hall.cables.find((c) => c.to === "device-2")!.id;
  feeder = hall.cables.find((c) => c.kind === "feeder")!.id;
}, 20_000);

const routeLegsOf = (result: RoutingResult, cableId: string) => {
  const r = result.routes.find((x) => x.cableId === cableId)!;
  return result.routeLegs.filter((s) => s.routeId === r.id);
};
const drillsOf = (result: RoutingResult, cableId: string) =>
  result.drillPoints.filter((d) => d.cableIds.includes(cableId)).map((d) => d.position);

describe("moveDrop: a ceiling Waypoint tied to a cable end", () => {
  it("adds a ceiling Waypoint recording the end; the end then runs along the wall zone and rises through the new hole", () => {
    expect(drillsOf(routed(hall).result, cooktop)).toContainEqual({ x: 10000, y: 2500, z: CEILING });
    const plan = applyEdit(hall, {
      type: "moveDrop",
      ends: [{ cableId: cooktop, end: "to" }],
      position: { x: 9820, y: 4540, z: CEILING },
    });
    expect(plan.waypoints).toEqual([
      { id: "waypoint-1", cableId: cooktop, position: { x: 10000, y: 4500, z: CEILING }, end: "to" },
    ]);
    const { result } = routed(plan);
    const drills = drillsOf(result, cooktop);
    expect(drills).toContainEqual({ x: 10000, y: 4500, z: CEILING });
    expect(drills).not.toContainEqual({ x: 10000, y: 2500, z: CEILING });
    const routeLegs = routeLegsOf(result, cooktop);
    // Down the new hole, then along the upper zone to the cooktop's stub.
    expect(routeLegs.find((s) => s.kind === "drop" && s.path[0]!.y === 4500)!.path.at(0)).toEqual({
      x: 10000,
      y: 4500,
      z: PLANE,
    });
    expect(routeLegs.filter((s) => s.kind === "wall-zone").map((s) => s.path)).toEqual([
      [
        { x: 10000, y: 4500, z: 2400 },
        { x: 10000, y: 2500, z: 2400 },
      ],
    ]);
  });

  it("puts a from-end Waypoint first on the Route and a to-end one last, and moves an end's Waypoint rather than adding another", () => {
    let plan = applyEdit(hall, {
      type: "addWaypoints",
      cableIds: [cooktop],
      position: { x: 5000, y: 3000, z: PLANE },
    });
    plan = applyEdit(plan, {
      type: "moveDrop",
      ends: [{ cableId: cooktop, end: "to" }],
      position: { x: 10000, y: 4500, z: CEILING },
    });
    plan = applyEdit(plan, {
      type: "moveDrop",
      ends: [{ cableId: cooktop, end: "from" }],
      position: { x: 0, y: 4000, z: CEILING },
    });
    const r = plan.routes.find((x) => x.cableId === cooktop)!;
    expect(r.waypointIds).toEqual(["waypoint-3", "waypoint-1", "waypoint-2"]);
    plan = applyEdit(plan, {
      type: "moveDrop",
      ends: [{ cableId: cooktop, end: "to" }],
      position: { x: 10000, y: 5000, z: CEILING },
    });
    expect(plan.waypoints.find((w) => w.id === "waypoint-2")!.position).toEqual({
      x: 10000,
      y: 5000,
      z: CEILING,
    });
    expect(plan.waypoints).toHaveLength(3);
    const drills = drillsOf(routed(plan).result, cooktop);
    expect(drills).toContainEqual({ x: 0, y: 4000, z: CEILING });
    expect(drills).toContainEqual({ x: 10000, y: 5000, z: CEILING });
    // A run Waypoint added after it: moving the Drop again puts its Waypoint last once more.
    plan = applyEdit(plan, {
      type: "addWaypoints",
      cableIds: [cooktop],
      position: { x: 6000, y: 3000, z: PLANE },
    });
    expect(plan.routes.find((x) => x.cableId === cooktop)!.waypointIds.at(-1)).toBe("waypoint-4");
    plan = applyEdit(plan, {
      type: "moveDrop",
      ends: [{ cableId: cooktop, end: "to" }],
      position: { x: 10000, y: 4500, z: CEILING },
    });
    expect(plan.routes.find((x) => x.cableId === cooktop)!.waypointIds).toEqual([
      "waypoint-3",
      "waypoint-1",
      "waypoint-4",
      "waypoint-2",
    ]);
  });

  it("gives the same routes for the same plan (deterministic)", () => {
    const plan = applyEdit(hall, {
      type: "moveDrop",
      ends: [{ cableId: cooktop, end: "to" }],
      position: { x: 10000, y: 4500, z: CEILING },
    });
    expect(route(buildRoutingInput(plan))).toEqual(route(buildRoutingInput(plan)));
  });

  it("Put the Drill point back: removing the Waypoint gives the old routes", () => {
    const moved = applyEdit(hall, {
      type: "moveDrop",
      ends: [{ cableId: cooktop, end: "to" }],
      position: { x: 10000, y: 4500, z: CEILING },
    });
    const back = applyEdit(moved, { type: "removeWaypoints", waypointIds: ["waypoint-1"] });
    expect(back.waypoints).toEqual([]);
    expect(routed(back).result.routeLegs).toEqual(routed(hall).result.routeLegs);
  });

  it("refuses a cable the Plan does not have", () => {
    expect(() =>
      applyEdit(hall, {
        type: "moveDrop",
        ends: [{ cableId: "cable:nothing", end: "to" }],
        position: { x: 0, y: 0, z: CEILING },
      }),
    ).toThrow(EditError);
  });
});

describe("moveBoxTo and unlockBox", () => {
  it("moves a proposed box, which stays locked there as moved by the user, and its cables re-route to it", () => {
    const plan = applyEdit(hall, { type: "moveBoxTo", boxId: BOX, position: { x: 7040, y: 20 } });
    const box = plan.boxes.find((b) => b.id === BOX)!;
    expect(box).toMatchObject({ position: { x: 7000, y: 0, z: 2400 }, locked: true, moved: true });
    const { result } = routed(plan);
    expect(drillsOf(result, feeder)).toContainEqual({ x: 7000, y: 0, z: CEILING });
    // Another edit keeps it where it was moved.
    const later = applyEdit(plan, {
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: "wall-face-3",
      offsetMm: 2000,
    });
    expect(later.boxes.find((b) => b.id === BOX)!.position).toEqual({ x: 7000, y: 0, z: 2400 });
  });

  it("Unlock sends a moved box back to the proposal", () => {
    const moved = applyEdit(hall, { type: "moveBoxTo", boxId: BOX, position: { x: 7000, y: 0 } });
    const plan = applyEdit(moved, { type: "unlockBox", boxId: BOX });
    const box = plan.boxes.find((b) => b.id === BOX)!;
    expect(box.position).toEqual(hall.boxes.find((b) => b.id === BOX)!.position);
    expect(box.locked).toBe(false);
    expect(box.moved).toBeUndefined();
  });

  it("Unlock gives a room's second box its own slot back, beside the box still locked", async () => {
    const sample = (await createProjectFromSample(createMemoryFolder())).plan;
    const byRoom = new Map<string, string[]>();
    for (const b of sample.boxes) byRoom.set(b.spaceId, [...(byRoom.get(b.spaceId) ?? []), b.id]);
    const pair = [...byRoom.values()].find((ids) => ids.length === 2)!;
    for (const id of pair) {
      const before = sample.boxes.find((b) => b.id === id)!.position;
      const moved = applyEdit(sample, {
        type: "moveBoxTo",
        boxId: id,
        position: { x: before.x + 1000, y: before.y },
      });
      const back = applyEdit(moved, { type: "unlockBox", boxId: id });
      expect(back.boxes.find((b) => b.id === id)!.position).toEqual(before);
    }
  });

  it("moves a box you placed without marking it moved, and refuses Unlock on it", () => {
    const placed = applyEdit(hall, {
      type: "addBox",
      spaceId: "space-2",
      position: { x: 2000, y: 160, z: 2400 },
    });
    const id = placed.boxes.find((b) => b.id.startsWith("box-"))!.id;
    const plan = applyEdit(placed, { type: "moveBoxTo", boxId: id, position: { x: 3000, y: 160 } });
    const box = plan.boxes.find((b) => b.id === id)!;
    expect(box.position).toEqual({ x: 3000, y: 200, z: 2400 });
    expect(box.moved).toBeUndefined();
    expect(() => applyEdit(plan, { type: "unlockBox", boxId: id })).toThrow(EditError);
  });

  it("refuses a box the Plan does not have", () => {
    expect(() => applyEdit(hall, { type: "moveBoxTo", boxId: "box-9", position: { x: 0, y: 0 } })).toThrow(
      EditError,
    );
    expect(() => applyEdit(hall, { type: "unlockBox", boxId: "box-9" })).toThrow(EditError);
  });
});
