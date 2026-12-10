import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  route,
  type Plan,
  type RoutingResult,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };

const rect = (x0: number, x1: number, y0: number, y1: number) => [
  { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
  { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
  { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
  { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
];

/**
 * A frozen plan with one Level (level-1, ceiling 2700, attic cable plane 2950; its Outdoor area is
 * space-1) and two rooms of type "other" side by side, inside a 300 mm exterior Wall:
 * - space-2 "A", x 0..3000, y 0..3000. Faces: wall-face-1 top (0,0)→(3000,0), wall-face-2 right
 *   (3000,0)→(3000,3000), wall-face-3 bottom (3000,3000)→(0,3000), wall-face-4 left (0,3000)→(0,0).
 * - space-3 "B", x 3200..7200, y 0..3000, behind a 200 mm partition. Faces: wall-face-5 top
 *   (3200,0)→(7200,0), wall-face-6 right, wall-face-7 bottom (7200,3000)→(3200,3000), wall-face-8
 *   left (3200,3000)→(3200,0), the partner of wall-face-2.
 * - The exterior faces: wall-face-9 top (-300,-300)→(7500,-300), 10 right, 11 bottom, 12 left.
 * - A door in the partition (wall-face-2, 1050..1950), so A's box sits at (3000,1500,2400) and
 *   B's at (3200,1500,2400). The board (device-1) is on A's left Wall at (0,2500), 1400 high.
 */
let base: Plan;
/**
 * One long room, space-2, x 0..10000, y 0..6000, inside a 300 mm exterior Wall, with Wall zones set
 * to `vertical` (no horizontal zones), so cables between its ends go through the attic. Faces:
 * wall-face-1 top (0,0)→(10000,0), wall-face-2 right (10000,0)→(10000,6000), wall-face-3 bottom,
 * wall-face-4 left (0,6000)→(0,0). The board is at (0,3000); a cooktop (device-2) at (10000,2500)
 * and an oven (device-3) at (10000,3500) each get a direct cable from it.
 */
let hall: Plan;

async function level() {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  return applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
}

beforeAll(async () => {
  let plan = applyEdit(await level(), {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0, 3000, 0, 3000), ...rect(3200, 7200, 0, 3000), ...rect(-300, 7500, -300, 3300)],
  });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 1500, y: 1500 }, name: "A" });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 5200, y: 1500 }, name: "B" });
  plan = applyEdit(plan, {
    type: "addOpening",
    wallFaceId: "wall-face-2",
    openingType: "door-90",
    offsetMm: 1050,
  });
  base = deepFreeze(onFace(plan, "wall-face-4", 500, "board"));

  let h = applyEdit(await level(), {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0, 10000, 0, 6000), ...rect(-300, 10300, -300, 6300)],
  });
  h = applyEdit(h, { type: "addRoom", levelId: "level-1", point: { x: 5000, y: 3000 }, name: "Hall" });
  h = applyEdit(h, { type: "setPreferences", preferences: { wallZoneDefault: "vertical" } });
  h = onFace(h, "wall-face-4", 3000, "board");
  h = onFace(h, "wall-face-2", 2500, "cooktop");
  hall = deepFreeze(onFace(h, "wall-face-2", 3500, "oven"));
});

const boxOf = (space: string, crossSection: number) => `box:${space}:room-junction:${crossSection}`;
const A = "space-2";
const B = "space-3";

const ceiling = (plan: Plan, position: Pt, deviceType = "light-ceiling") =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "ceiling", levelId: "level-1", position });
function onFace(plan: Plan, wallFaceId: string, offsetMm: number, deviceType = "socket") {
  return applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });
}
const rectangle = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const withArea = (plan: Plan, kind: "trunk" | "avoid" | "keep-out", polygon: Pt[]) =>
  applyEdit(plan, { type: "addAtticArea", levelId: "level-1", kind, polygon });

const routed = (plan: Plan) => route(buildRoutingInput(plan));
const cableOf = (plan: Plan, kind: string, from: string, to: string) => {
  const cable = plan.cables.find((c) => c.kind === kind && c.from === from && c.to === to);
  if (cable === undefined) throw new Error(`no ${kind} ${from} → ${to}`);
  return cable.id;
};
const direct = (plan: Plan, device: string) => cableOf(plan, "direct", "device-1", device);

/** A cable's Route legs as `kind x,y,z → x,y,z …`. */
function routeLegsOf(result: RoutingResult, cableId: string): string[] {
  const routeOf = result.routes.find((r) => r.cableId === cableId);
  if (routeOf === undefined) return [];
  return routeOf.legIds.map((id) => {
    const s = result.routeLegs.find((x) => x.id === id)!;
    return `${s.kind} ${s.path.map((p) => `${p.x},${p.y},${p.z}`).join(" → ")}`;
  });
}
const atticPoints = (result: RoutingResult, cableId: string) => {
  const routeOf = result.routes.find((r) => r.cableId === cableId)!;
  return result.routeLegs
    .filter((s) => s.kind === "attic" && s.routeId === routeOf.id)
    .flatMap((s) => s.path);
};

/** A cable's attic route as 100 mm lattice steps (`x,y>x,y`, either way round). */
function atticSteps(result: RoutingResult, cableId: string): Set<string> {
  const steps = new Set<string>();
  const path = (s: RoutingResult["routeLegs"][number]) => s.path;
  const routeOf = result.routes.find((r) => r.cableId === cableId)!;
  for (const s of result.routeLegs.filter((x) => x.kind === "attic" && x.routeId === routeOf.id).map(path)) {
    for (let i = 1; i < s.length; i++) {
      const [a, b] = [s[i - 1]!, s[i]!];
      const n = Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 100);
      for (let k = 0; k < n; k++) {
        const p = `${a.x + ((b.x - a.x) * k) / n},${a.y + ((b.y - a.y) * k) / n}`;
        const q = `${a.x + ((b.x - a.x) * (k + 1)) / n},${a.y + ((b.y - a.y) * (k + 1)) / n}`;
        steps.add(p < q ? `${p}>${q}` : `${q}>${p}`);
      }
    }
  }
  return steps;
}
/** How many of the steps have their middle in a rectangle, its border included. */
const stepsInside = (steps: Iterable<string>, x0: number, y0: number, x1: number, y1: number) =>
  [...steps].filter((step) => {
    const [p, q] = step.split(">").map((v) => v.split(",").map(Number));
    const [mx, my] = [(p![0]! + q![0]!) / 2, (p![1]! + q![1]!) / 2];
    return mx >= x0 && mx <= x1 && my >= y0 && my <= y1;
  }).length;

describe("route: a room", () => {
  it("runs a socket on the box's Wall along the upper wall zone and down a Device stub", () => {
    const plan = onFace(base, "wall-face-2", 500); // (3000, 500), 300 high
    const result = routed(plan);
    const chain = cableOf(plan, "chain-hop", boxOf(A, 2.5), "device-2");
    expect(routeLegsOf(result, chain)).toEqual([
      "wall-zone 3000,1500,2400 → 3000,500,2400",
      "device-stub 3000,500,2400 → 3000,500,300",
    ]);
    expect(result.drillPoints.filter((d) => d.cableIds.includes(chain))).toEqual([]);
  });

  it("reaches a socket under a window along the lower zone, from the vertical zone beside the nearer jamb", () => {
    // A 1.2 m window on A's top Wall, 1000..2200 along it, sill 900; a socket under it at (2000, 0).
    let plan = applyEdit(base, {
      type: "addOpening",
      wallFaceId: "wall-face-1",
      openingType: "window-120",
      offsetMm: 1000,
    });
    plan = onFace(plan, "wall-face-1", 2000);
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    const chain = cableOf(plan, "chain-hop", boxOf(A, 2.5), "device-2");
    expect(routeLegsOf(result, chain)).toEqual([
      "wall-zone 3000,1500,2400 → 3000,0,2400 → 2400,0,2400 → 2400,0,300 → 2000,0,300",
    ]);

    // Higher up, still under the sill, a Device stub goes up from the lower zone; the nearer jamb is now the left one.
    const higher = applyEdit(
      applyEdit(base, {
        type: "addOpening",
        wallFaceId: "wall-face-1",
        openingType: "window-120",
        offsetMm: 1000,
      }),
      {
        type: "addDevice",
        deviceType: "socket",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 1200,
        heightMm: 700,
      },
    );
    const hop = cableOf(higher, "chain-hop", boxOf(A, 2.5), "device-2");
    expect(routeLegsOf(routed(higher), hop)).toEqual([
      "wall-zone 3000,1500,2400 → 3000,0,2400 → 800,0,2400 → 800,0,300 → 1200,0,300",
      "device-stub 1200,0,300 → 1200,0,700",
    ]);
  });

  it("reaches a ceiling light by a Drop from the attic, through one ceiling Drill point", () => {
    const plan = ceiling(base, { x: 1500, y: 1500 });
    const result = routed(plan);
    const chain = cableOf(plan, "chain-hop", boxOf(A, 1.5), "device-2");
    expect(routeLegsOf(result, chain)).toEqual([
      "drop 3000,1500,2400 → 3000,1500,2950",
      "attic 3000,1500,2950 → 1500,1500,2950",
      "drop 1500,1500,2950 → 1500,1500,2700",
    ]);
    expect(result.drillPoints.filter((d) => d.cableIds.includes(chain)).map((d) => d.id)).toEqual([
      "drill:ceiling:level-1:1500:1500",
      "drill:ceiling:level-1:3000:1500",
    ]);
  });

  it("lets cost decide between the Drop straight above a wall device and the upper wall zone", () => {
    // A socket on A's far Wall: about 6 m round the upper zone, or two Drops and 3 m of attic.
    const plan = onFace(base, "wall-face-4", 1500); // (0, 1500)
    const chain = cableOf(plan, "chain-hop", boxOf(A, 2.5), "device-2");
    expect(routeLegsOf(routed(plan), chain).map((s) => s.split(" ")[0])).toEqual([
      "wall-zone",
      "device-stub",
    ]);

    const weights = plan.preferences.routingWeights;
    const cheapDrills = applyEdit(plan, {
      type: "setPreferences",
      preferences: { routingWeights: { ...weights, room: { ...weights.room, drillPoint: 0 } } },
    });
    expect(routeLegsOf(routed(cheapDrills), chain)).toEqual([
      "drop 3000,1500,2400 → 3000,1500,2950",
      "attic 3000,1500,2950 → 0,1500,2950",
      "drop 0,1500,2950 → 0,1500,2400",
      "device-stub 0,1500,2400 → 0,1500,300",
    ]);
  });

  it("joins two rooms' boxes straight through the partition, with a Drill point in the Wall", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 });
    plan = ceiling(plan, { x: 5200, y: 1500 });
    const result = routed(plan);
    const hub = cableOf(plan, "hub-link", boxOf(A, 1.5), boxOf(B, 1.5));
    expect(routeLegsOf(result, hub)).toEqual(["wall-zone 3000,1500,2400 → 3200,1500,2400"]);
    const holes = result.drillPoints.filter((d) => d.cableIds.includes(hub));
    expect(holes.map((d) => [d.kind, d.surfaceId, d.position])).toEqual([
      ["wall", "wall:wall-face-2:wall-face-8", { x: 3100, y: 1500, z: 2400 }],
    ]);
  });

  it("takes a Socket chain that crosses into the next room through the partition", () => {
    // Proposed chains stay in their room; a chain from A's box to a socket in B still routes.
    let plan = onFace(base, "wall-face-2", 500); // A's socket at (3000, 500), so A has a 2.5 box
    plan = onFace(plan, "wall-face-8", 2500); // B's socket at (3200, 500)
    const cable = { ...plan.cables.find((c) => c.to === "device-3")! };
    cable.from = boxOf(A, 2.5);
    cable.id = "cable:circuit-2:chain-hop:a-to-b:1";
    const crossing: Plan = { ...plan, cables: [...plan.cables, cable] };
    const result = routed(crossing);
    expect(routeLegsOf(result, cable.id)).toEqual([
      "wall-zone 3000,1500,2400 → 3200,1500,2400 → 3200,500,2400",
      "device-stub 3200,500,2400 → 3200,500,300",
    ]);
    expect(result.drillPoints.filter((d) => d.cableIds.includes(cable.id)).map((d) => d.kind)).toEqual([
      "wall",
    ]);
  });
});

describe("route: outdoor", () => {
  const outdoorSocket = (plan: Plan, offsetMm: number) =>
    applyEdit(plan, {
      type: "addDevice",
      deviceType: "socket",
      mount: "exterior-wall",
      wallFaceId: "wall-face-9", // A's top Wall, outside: (-300,-300) → (7500,-300)
      offsetMm,
    });
  /** The plan points of a cable's route that are not on the room side of the exterior Wall (y < 0). */
  const outside = (result: RoutingResult, cableId: string) => {
    const routeOf = result.routes.find((r) => r.cableId === cableId)!;
    return result.routeLegs
      .filter((s) => s.routeId === routeOf.id)
      .flatMap((s) => s.path)
      .filter((p) => p.y < 0);
  };

  it("reaches an outdoor device from the room behind it, through a Drill point in the exterior Wall", () => {
    const plan = outdoorSocket(base, 1300); // (1000, -300), 300 high
    const result = routed(plan);
    const chain = cableOf(plan, "chain-hop", boxOf(A, 2.5), "device-2");
    expect(result.warnings).toEqual([]);
    expect(routeLegsOf(result, chain)).toEqual([
      "wall-zone 3000,1500,2400 → 3000,0,2400 → 1000,0,2400",
      "device-stub 1000,0,2400 → 1000,0,300 → 1000,-300,300",
    ]);
    const holes = result.drillPoints.filter((d) => d.cableIds.includes(chain));
    expect(holes.map((d) => [d.kind, d.surfaceId, d.position])).toEqual([
      ["wall", "wall:wall-face-1:wall-face-9", { x: 1000, y: -150, z: 300 }],
    ]);
    // On the outer face only the Device stub's last step through the Wall ends at the device.
    expect(outside(result, chain)).toEqual([{ x: 1000, y: -300, z: 300 }]);
  });

  it("reaches a user-placed outdoor box by a Drop on the inside face above it, through the exterior Wall", () => {
    let plan = outdoorSocket(base, 1300);
    plan = outdoorSocket(plan, 2300); // (2000, -300)
    // A box the user put outdoors with the Box tool (16 cm out from the Wall, 2 m up): it takes
    // the outdoor sockets.
    const at = { x: 1500, y: -460, z: 2000 };
    const withBox = deepFreeze(applyEdit(plan, { type: "addBox", spaceId: "space-1", position: at }));
    const feeder = cableOf(withBox, "feeder", "device-1", "box-1");
    const first = cableOf(withBox, "chain-hop", "box-1", "device-2");
    const second = cableOf(withBox, "chain-hop", "device-2", "device-3");
    const result = routed(withBox);
    expect(result.warnings).toEqual([]);
    // The box is reached from straight behind it, (1500, 0) on A's top face.
    expect(routeLegsOf(result, feeder).slice(-2)).toEqual([
      "drop 1500,0,2400 → 1500,0,2000",
      "device-stub 1500,0,2000 → 1500,-460,2000",
    ]);
    expect(result.drillPoints.filter((d) => d.cableIds.includes(feeder)).map((d) => d.position)).toEqual([
      { x: 1500, y: -150, z: 2000 },
    ]);
    // Every cable stays on the room side but for its last step through the Wall.
    expect(outside(result, feeder)).toEqual([at]);
    expect(outside(result, first)).toEqual([at, { x: 1000, y: -300, z: 300 }]);
    expect(outside(result, second)).toEqual([
      { x: 1000, y: -300, z: 300 },
      { x: 2000, y: -300, z: 300 },
    ]);
  });
});

describe("route: the summary", () => {
  it("gives each routed cable's length, the length along its saved path", () => {
    const result = routed(hall);
    const along = (cableId: string) => {
      const routeId = result.routes.find((r) => r.cableId === cableId)!.id;
      let mm = 0;
      for (const s of result.routeLegs.filter((s) => s.routeId === routeId))
        for (let i = 1; i < s.path.length; i++)
          mm += Math.hypot(
            s.path[i]!.x - s.path[i - 1]!.x,
            s.path[i]!.y - s.path[i - 1]!.y,
            s.path[i]!.z - s.path[i - 1]!.z,
          );
      return mm;
    };
    expect(result.routes.length).toBeGreaterThan(0);
    // Within a few mm: the router counts whole mm per graph edge.
    for (const r of result.routes)
      expect(Math.abs(result.summary.lengthByCableMm[r.cableId]! - along(r.cableId))).toBeLessThan(10);
  });
});

describe("route: attic areas", () => {
  it("pulls two cables into a Trunk area and runs them together there", () => {
    const plan = withArea(hall, "trunk", rectangle(1000, 4500, 9000, 4900));
    const result = routed(plan);
    const cooktop = atticSteps(result, direct(plan, "device-2"));
    const oven = atticSteps(result, direct(plan, "device-3"));
    const shared = [...cooktop].filter((s) => oven.has(s));
    expect(stepsInside(shared, 1000, 4500, 9000, 4900) * 100).toBeGreaterThanOrEqual(7000);
    expect(result.summary.trunkLengthMm).toBeGreaterThanOrEqual(14000);
    // Without the Trunk area they go straight across, nowhere near it.
    expect(stepsInside(atticSteps(routed(hall), direct(hall, "device-2")), 1000, 4500, 9000, 4900)).toBe(0);
  });

  it("goes round a Keep-out area, and gives No route found when it closes the way", () => {
    const plan = withArea(hall, "keep-out", rectangle(4000, 1000, 6000, 5000));
    const result = routed(plan);
    const points = atticPoints(result, direct(plan, "device-2"));
    expect(points.every((p) => !(p.x > 4000 && p.x < 6000 && p.y > 1000 && p.y < 5000))).toBe(true);
    expect(points.some((p) => p.y <= 1000 || p.y >= 5000)).toBe(true);
    expect(result.warnings).toEqual([]);

    const closed = withArea(hall, "keep-out", rectangle(4000, -500, 6000, 6500));
    const blocked = routed(closed);
    expect(blocked.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([
      ["no-route-found", [direct(closed, "device-2")]],
      ["no-route-found", [direct(closed, "device-3")]],
    ]);
    expect(blocked.routes).toEqual([]);
    expect(blocked.summary.noRouteCount).toBe(2);
    // Opening the way again clears it.
    expect(routed(hall).warnings).toEqual([]);
  });

  it("crosses an Avoid area only when the way round is too long, bundled, short and straight", () => {
    const around = routed(withArea(hall, "avoid", rectangle(4000, 1000, 6000, 5000)));
    expect(around.crossings).toEqual([]);

    const wide = withArea(hall, "avoid", rectangle(4000, -500, 6000, 6500));
    const across = routed(wide);
    expect(across.crossings).toHaveLength(1);
    const crossing = across.crossings[0]!;
    expect(crossing.areaId).toBe("attic-area-1");
    expect(crossing.cableIds).toEqual([direct(wide, "device-2"), direct(wide, "device-3")]);
    expect(crossing.lengthMm).toBe(2000);
    expect(crossing.pieces.every(([a, b]) => a.y === b.y && a.y === crossing.pieces[0]![0].y)).toBe(true);
  });
});

/** The plan with some of the attic routing settings changed (Project settings → Routing). */
const withAttic = (plan: Plan, attic: Partial<Plan["preferences"]["routingWeights"]["attic"]>) => {
  const weights = plan.preferences.routingWeights;
  return applyEdit(plan, {
    type: "setPreferences",
    preferences: { routingWeights: { ...weights, attic: { ...weights.attic, ...attic } } },
  });
};
const insideRect = (p: Pt, x0: number, y0: number, x1: number, y1: number) =>
  p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1;

describe("route: Allow Crossings of Avoid areas (#314)", () => {
  it("off, never enters an Avoid area: No route found when there is no way round", () => {
    const wide = withArea(hall, "avoid", rectangle(4000, -500, 6000, 6500));
    expect(routed(wide).crossings).toHaveLength(1);
    const off = routed(withAttic(wide, { allowCrossings: false }));
    expect(off.crossings).toEqual([]);
    expect(off.routes).toEqual([]);
    expect(off.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([
      ["no-route-found", [direct(wide, "device-2")]],
      ["no-route-found", [direct(wide, "device-3")]],
    ]);
  });

  it("off, goes round an Avoid area it would cross when crossing is cheap", () => {
    // At ×1 an Avoid area costs no more than open attic, so the cable runs straight through it.
    const plan = withAttic(withArea(hall, "avoid", rectangle(4000, 1000, 6000, 5000)), {
      avoidAreaPercent: 100,
    });
    const cable = direct(plan, "device-2");
    expect(routed(plan).crossings.map((c) => c.cableIds)).toContainEqual([cable, direct(plan, "device-3")]);
    const off = routed(withAttic(plan, { allowCrossings: false }));
    expect(off.crossings).toEqual([]);
    expect(off.warnings).toEqual([]);
    expect(atticPoints(off, cable).some((p) => insideRect(p, 4000, 1000, 6000, 5000))).toBe(false);
  });

  it("off, lets the cable with a Waypoint inside an Avoid area pass it, with its Warning", () => {
    const wide = withAttic(withArea(hall, "avoid", rectangle(4000, -500, 6000, 6500)), {
      allowCrossings: false,
    });
    const cable = direct(wide, "device-2");
    const at = { x: 5000, y: 3000, z: 2950 };
    const plan: Plan = { ...wide, waypoints: [{ id: "waypoint-1", cableId: cable, position: at }] };
    const result = routed(plan);
    expect(atticPoints(result, cable)).toContainEqual(at);
    expect(result.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([
      ["route-through-keep-out", [cable, "waypoint-1"]],
      ["no-route-found", [direct(plan, "device-3")]],
    ]);
    // It still passes an Avoid area: a Crossing.
    expect(result.crossings.map((c) => c.cableIds)).toEqual([[cable]]);
  });
});

/** Attic cable outside Trunk areas. */
const outsideTrunks = (result: RoutingResult) => result.summary.atticLengthMm - result.summary.trunkLengthMm;

/**
 * A cable's attic route in route order as lattice steps, split into the open attic before the
 * first step that touches one of the rectangles (`x0, y0, x1, y1`, border included), the steps
 * from there to the last such step, and the open attic after it; lengths in whole mm per step.
 */
function atticStretches(result: RoutingResult, cableId: string, rects: number[][]) {
  const routeOf = result.routes.find((r) => r.cableId === cableId)!;
  const steps: { p: Pt; q: Pt; mm: number; inArea: boolean }[] = [];
  const within = (p: Pt) =>
    rects.some(([x0, y0, x1, y1]) => p.x >= x0! && p.x <= x1! && p.y >= y0! && p.y <= y1!);
  for (const id of routeOf.legIds) {
    const leg = result.routeLegs.find((l) => l.id === id)!;
    if (leg.kind !== "attic") continue;
    for (let i = 1; i < leg.path.length; i++) {
      const [a, b] = [leg.path[i - 1]!, leg.path[i]!];
      const n = Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 100);
      for (let k = 0; k < n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
        const q = { x: a.x + ((b.x - a.x) * (k + 1)) / n, y: a.y + ((b.y - a.y) * (k + 1)) / n };
        steps.push({
          p,
          q,
          mm: Math.round(Math.hypot(q.x - p.x, q.y - p.y)),
          inArea: within(p) || within(q),
        });
      }
    }
  }
  const first = steps.findIndex((s) => s.inArea);
  const last = steps.map((s) => s.inArea).lastIndexOf(true);
  const mm = (list: typeof steps) => list.reduce((sum, s) => sum + s.mm, 0);
  return {
    before: mm(steps.slice(0, first)),
    between: steps.slice(first, last + 1),
    after: mm(steps.slice(last + 1)),
  };
}

describe("route: Attic outside any area (#314)", () => {
  it("Avoid prices it like an Avoid area: less attic cable outside the Trunk area", () => {
    // A Trunk area along the far Wall, at the edge of what the searches look at.
    const plan = withArea(hall, "trunk", rectangle(1000, 5500, 9000, 5900));
    const neutral = routed(plan);
    const avoid = routed(withAttic(plan, { outsideAreas: "avoid" }));
    expect(avoid.summary.trunkLengthMm).toBeGreaterThan(neutral.summary.trunkLengthMm);
    expect(outsideTrunks(avoid)).toBeLessThan(outsideTrunks(neutral));
    // Open attic priced like an Avoid area is not an Avoid area: no Crossings.
    expect(avoid.crossings).toEqual([]);
    expect(avoid.warnings).toEqual([]);
  });

  /** Two Trunk areas along the far Wall with a 1 m gap between them, x 4500..5500. */
  const T1 = [500, 4500, 4500, 5000];
  const T2 = [5500, 4500, 9500, 5000];
  const BRIDGE = [4500, 4500, 5500, 5000];
  const trunks = () =>
    withArea(
      withArea(hall, "trunk", rectangle(...(T1 as [number, number, number, number]))),
      "trunk",
      rectangle(...(T2 as [number, number, number, number])),
    );

  it("Keep-out with no Trunk or Avoid area drawn leaves no way through the attic", () => {
    const plan = withAttic(hall, { outsideAreas: "keep-out" });
    expect(routed(plan).summary.noRouteCount).toBe(2);
  });

  it("Keep-out leaves open attic off the way between areas: No route found across the gap", () => {
    const plan = withAttic(trunks(), { outsideAreas: "keep-out" });
    const result = routed(plan);
    expect(result.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([
      ["no-route-found", [direct(plan, "device-2")]],
      ["no-route-found", [direct(plan, "device-3")]],
    ]);
    // Priced like an Avoid area instead, the cables cross the gap.
    expect(routed(withAttic(plan, { outsideAreas: "avoid" })).warnings).toEqual([]);
  });

  it("Keep-out uses it only for the short way from the nearest Trunk or Avoid area to each Drop", () => {
    const keepOut = withAttic(trunks(), { outsideAreas: "keep-out" });
    const plan = withArea(keepOut, "avoid", rectangle(...(BRIDGE as [number, number, number, number])));
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    const cooktop = direct(plan, "device-2");
    const oven = direct(plan, "device-3");
    expect(result.crossings.map((c) => c.cableIds)).toEqual([[cooktop, oven]]);
    // The board's Drop (0,3000) to the nearest Trunk lattice step, (400,4400)→(500,4500): 4 diagonal
    // steps and 10 straight ones. The cooktop's (10000,2500) to (9600,4400)→(9500,4500): 4 and 15,
    // the oven's (10000,3500): 4 and 5. In between the cable never leaves the areas.
    for (const [cable, end] of [
      [cooktop, 4 * 141 + 15 * 100],
      [oven, 4 * 141 + 5 * 100],
    ] as const) {
      const { before, between, after } = atticStretches(result, cable, [T1, T2, BRIDGE]);
      expect([before, after]).toEqual([4 * 141 + 10 * 100, end]);
      expect(between.every((s) => s.inArea)).toBe(true);
    }
    // With Crossings off the Avoid area is closed too.
    expect(routed(withAttic(plan, { allowCrossings: false })).summary.noRouteCount).toBe(2);
  });

  it("Keep-out lets the cable with a Waypoint in open attic pass it, with its Warning", () => {
    const keepOut = withAttic(trunks(), { outsideAreas: "keep-out" });
    const cable = direct(keepOut, "device-2");
    const at = { x: 5000, y: 3000, z: 2950 };
    const plan: Plan = { ...keepOut, waypoints: [{ id: "waypoint-1", cableId: cable, position: at }] };
    const result = routed(plan);
    expect(atticPoints(result, cable)).toContainEqual(at);
    expect(result.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([
      ["route-through-keep-out", [cable, "waypoint-1"]],
      ["no-route-found", [direct(plan, "device-3")]],
    ]);
  });
});

describe("route: pins", () => {
  it("ends a cable at a locked box wherever the user put it", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 });
    const moved = { x: 1500, y: 3000, z: 2400 }; // over A's bottom Wall
    plan = {
      ...plan,
      boxes: plan.boxes.map((b) => (b.id === boxOf(A, 1.5) ? { ...b, position: moved } : b)),
    };
    const feeder = cableOf(plan, "feeder", "device-1", boxOf(A, 1.5));
    expect(routeLegsOf(routed(plan), feeder).at(-1)!.endsWith("1500,3000,2400")).toBe(true);
  });

  it("passes a cable's Waypoint, and lists it on its Route", () => {
    const cable = direct(hall, "device-2");
    const at = { x: 5000, y: 5500, z: 2950 };
    const plan: Plan = { ...hall, waypoints: [{ id: "waypoint-1", cableId: cable, position: at }] };
    const result = routed(plan);
    expect(atticPoints(result, cable)).toContainEqual(at);
    expect(result.routes.find((r) => r.cableId === cable)!.waypointIds).toEqual(["waypoint-1"]);
    expect(atticPoints(result, direct(plan, "device-3"))).not.toContainEqual(at);
  });

  it("lets only the cable with a Waypoint inside a Keep-out area cross it", () => {
    const closed = withArea(hall, "keep-out", rectangle(4000, -500, 6000, 6500));
    const cable = direct(closed, "device-2");
    const at = { x: 5000, y: 3000, z: 2950 };
    const plan: Plan = { ...closed, waypoints: [{ id: "waypoint-1", cableId: cable, position: at }] };
    const result = routed(plan);
    expect(atticPoints(result, cable)).toContainEqual(at);
    expect(result.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([
      ["route-through-keep-out", [cable, "waypoint-1"]],
      ["no-route-found", [direct(plan, "device-3")]],
    ]);
  });
});

describe("route: Warnings", () => {
  it("raises Box in the attic for a box above its Level's ceiling, routes from where it is, and clears", () => {
    const plan = ceiling(base, { x: 1500, y: 1500 });
    const raised: Plan = {
      ...plan,
      boxes: plan.boxes.map((b) =>
        b.id === boxOf(A, 1.5) ? { ...b, position: { x: 1500, y: 1000, z: 2800 } } : b,
      ),
    };
    const result = routed(raised);
    expect(result.warnings).toEqual([
      {
        ruleId: "box-in-attic",
        severity: "warning",
        objectIds: [boxOf(A, 1.5)],
        message: "Box in the attic",
      },
    ]);
    const chain = cableOf(raised, "chain-hop", boxOf(A, 1.5), "device-2");
    expect(routeLegsOf(result, chain)[0]).toBe("drop 1500,1000,2800 → 1500,1000,2950");
    expect(routed(plan).warnings).toEqual([]);
  });
});

describe("route: determinism", () => {
  const shuffled = (plan: Plan): Plan => ({
    ...plan,
    devices: [...plan.devices].reverse(),
    cables: [...plan.cables].reverse(),
    boxes: [...plan.boxes].reverse(),
    wallFaces: [...plan.wallFaces].reverse(),
    walls: [...plan.walls].reverse(),
    spaces: [...plan.spaces].reverse(),
    openings: [...plan.openings].reverse(),
    atticAreas: [...plan.atticAreas].reverse(),
  });

  it("gives the same result for shuffled input, on the sample house", async () => {
    const { plan } = await createProjectFromSample(createMemoryFolder());
    const result = routed(plan);
    expect(routed(shuffled(plan))).toEqual(result);
    const input = buildRoutingInput(plan);
    const reversed = {
      ...input,
      cables: [...input.cables].reverse(),
      terminals: [...input.terminals].reverse(),
      stretches: [...input.stretches].reverse(),
    };
    expect(route(reversed)).toEqual(result);
  }, 20_000);
});

describe("route: previous routes", () => {
  it("keeps previous Routes as they are and routes only cables that have none", () => {
    const plan = withArea(hall, "trunk", rectangle(1000, 4500, 9000, 4900));
    const full = routed(plan);
    const input = buildRoutingInput(plan);
    const same = route(input, full);
    expect([same.routes, same.routeLegs, same.drillPoints]).toEqual([
      full.routes,
      full.routeLegs,
      full.drillPoints,
    ]);

    const ovenRoute = full.routes.find((r) => r.cableId === direct(plan, "device-3"))!;
    const without = {
      routes: full.routes.filter((r) => r !== ovenRoute),
      routeLegs: full.routeLegs.filter((s) => s.routeId !== ovenRoute.id),
    };
    const again = route(input, without);
    expect([again.routes, again.routeLegs]).toEqual([full.routes, full.routeLegs]);
  });

  it("re-routes the affected cables, and a kept Route that no longer fits the plan", () => {
    const full = routed(hall);
    const oven = direct(hall, "device-3");
    // An unaffected cable whose old route still fits keeps it exactly.
    expect(route(buildRoutingInput(hall), full, [oven]).routes).toEqual(full.routes);
    // A Keep-out area across the old routes: the oven is affected; the cooktop's old route no longer fits.
    const blocked = withArea(hall, "keep-out", rectangle(4000, 1000, 6000, 5000));
    const result = route(buildRoutingInput(blocked), full, [oven]);
    for (const cable of [direct(hall, "device-2"), oven]) {
      expect(atticPoints(result, cable).some((p) => p.y <= 1000 || p.y >= 5000)).toBe(true);
    }
  });
});

describe("route: the sample house, previous routes", () => {
  it("keeps every Route it just made when given its own result back", async () => {
    const { plan } = await createProjectFromSample(createMemoryFolder());
    const input = buildRoutingInput(plan);
    const full = route(input);
    const again = route(input, full);
    expect([again.routes, again.routeLegs, again.drillPoints]).toEqual([
      full.routes,
      full.routeLegs,
      full.drillPoints,
    ]);
  }, 20_000);
});

describe("route: the sample house", () => {
  it("routes every cable but the detached Garage's Feeder, in under 2 s", async () => {
    const { plan } = await createProjectFromSample(createMemoryFolder());
    const started = performance.now();
    const result = routed(plan);
    const ms = performance.now() - started;
    // The Garage stands apart from the house: no attic or Wall joins them, and there are no outdoor runs.
    const garageFeeder = cableOf(plan, "feeder", "device-1", "box:space-9:room-junction:1.5");
    expect(result.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([["no-route-found", [garageFeeder]]]);
    expect(result.routes.map((r) => r.cableId)).toEqual(
      plan.cables.map((c) => c.id).filter((id) => id !== garageFeeder),
    );
    expect(ms).toBeLessThan(2000);
  }, 20_000);
});
