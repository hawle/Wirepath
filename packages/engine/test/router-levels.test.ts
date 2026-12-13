import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProject,
  defaultCircuitGroups,
  route,
  withTopology,
  type Plan,
  type RoutingResult,
} from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/* The router on two Levels (PRD #172 story 31, "Route rules" → Two Levels). */

type Pt = { x: number; y: number };

const rect = (x0: number, x1: number, y0: number, y1: number) => [
  { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
  { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
  { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
  { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
];

/**
 * A frozen two-Level house: one 3 × 3 m room per Level inside a 300 mm exterior Wall.
 * - level-1 "Ground" (floor 0, ceiling 2700), Outdoor area space-1, room space-2 "A", x 0..3000,
 *   y 0..3000. Faces: wall-face-1 top (0,0)→(3000,0), wall-face-2 right, wall-face-3 bottom,
 *   wall-face-4 left (0,3000)→(0,0); the exterior faces are wall-face-5..8.
 * - level-2 "First" (floor 3000, ceiling 5500, attic cable plane 5750), Outdoor area space-3,
 *   room space-4 "C". By default it stands exactly on A (faces wall-face-9..12, the same lines as
 *   1..4; exterior 13..16); `shift` moves the whole upper storey by that much in x and y.
 */
async function twoLevels(shift = 0): Promise<Plan> {
  let plan = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  plan = applyEdit(plan, {
    type: "addLevel",
    level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0, 3000, 0, 3000), ...rect(-300, 3300, -300, 3300)],
  });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 1500, y: 1500 }, name: "A" });
  plan = applyEdit(plan, {
    type: "addLevel",
    level: { name: "First", elevationMm: 3000, ceilingHeightMm: 2500 },
  });
  const s = shift;
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-2",
    faces: [...rect(s, 3000 + s, s, 3000 + s), ...rect(-300 + s, 3300 + s, -300 + s, 3300 + s)],
  });
  return applyEdit(plan, {
    type: "addRoom",
    levelId: "level-2",
    point: { x: 1500 + s, y: 1500 + s },
    name: "C",
  });
}

const onFace = (plan: Plan, wallFaceId: string, offsetMm: number, deviceType = "socket") =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId, offsetMm });
const ceiling = (plan: Plan, levelId: string, position: Pt) =>
  applyEdit(plan, { type: "addDevice", deviceType: "light-ceiling", mount: "ceiling", levelId, position });

const routed = (plan: Plan) => route(buildRoutingInput(plan));
const cableOf = (plan: Plan, kind: string, from: string, to: string) => {
  const cable = plan.cables.find((c) => c.kind === kind && c.from === from && c.to === to);
  if (cable === undefined) throw new Error(`no ${kind} ${from} → ${to}`);
  return cable.id;
};
const boxOf = (space: string, crossSection: number) => `box:${space}:room-junction:${crossSection}`;

/** A cable's Route legs as `kind x,y,z → x,y,z …`. */
function routeLegsOf(result: RoutingResult, cableId: string): string[] {
  const routeOf = result.routes.find((r) => r.cableId === cableId);
  if (routeOf === undefined) return [];
  return routeOf.legIds.map((id) => {
    const s = result.routeLegs.find((x) => x.id === id)!;
    return `${s.kind} ${s.path.map((p) => `${p.x},${p.y},${p.z}`).join(" → ")}`;
  });
}
const holesOf = (result: RoutingResult, cableId: string) =>
  result.drillPoints.filter((d) => d.cableIds.includes(cableId)).map((d) => d.id);

describe("route: stacked-wall Drops", () => {
  it("raises a Feeder from a ground-floor board up a stacked Wall, through a floor Drill point", async () => {
    let plan = onFace(await twoLevels(), "wall-face-4", 500, "board"); // (0, 2500), 1400 high
    plan = deepFreeze(onFace(plan, "wall-face-10", 500)); // C's socket at (3000, 500)
    const feeder = cableOf(plan, "feeder", "device-1", boxOf("space-4", 2.5));
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    // Up the board's stub, along A's upper zone to the vertical zone 20 cm from the corner, up
    // through the floor and C's Wall to C's upper zone (5200), along it to C's box.
    expect(routeLegsOf(result, feeder)).toEqual([
      "device-stub 0,2500,1400 → 0,2500,2400",
      "wall-zone 0,2500,2400 → 0,2800,2400",
      "drop 0,2800,2400 → 0,2800,5200",
      "wall-zone 0,2800,5200 → 0,1500,5200",
    ]);
    expect(holesOf(result, feeder)).toEqual(["drill:ceiling:level-1:0:2800"]);
  });

  it("takes a Drop from an upstairs board down through the floor into the Wall below", async () => {
    let plan = onFace(await twoLevels(), "wall-face-12", 500, "board"); // (0, 2500), 4400 absolute
    plan = deepFreeze(onFace(plan, "wall-face-2", 500)); // A's socket at (3000, 500)
    const feeder = cableOf(plan, "feeder", "device-1", boxOf("space-2", 2.5));
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    expect(routeLegsOf(result, feeder)).toEqual([
      "device-stub 0,2500,4400 → 0,2500,5200",
      "wall-zone 0,2500,5200 → 0,2800,5200",
      "drop 0,2800,5200 → 0,2800,2400",
      "wall-zone 0,2800,2400 → 0,1500,2400",
    ]);
    expect(holesOf(result, feeder)).toEqual(["drill:ceiling:level-1:0:2800"]);
  });

  it("gives No route found where the Walls of the two Levels do not line up within 10 cm", async () => {
    const lined = onFace(onFace(await twoLevels(90), "wall-face-4", 500, "board"), "wall-face-10", 500);
    expect(routed(lined).warnings).toEqual([]);

    let plan = onFace(await twoLevels(150), "wall-face-4", 500, "board");
    plan = deepFreeze(onFace(plan, "wall-face-10", 500));
    const feeder = cableOf(plan, "feeder", "device-1", boxOf("space-4", 2.5));
    const result = routed(plan);
    expect(result.warnings.map((w) => [w.ruleId, w.objectIds])).toEqual([["no-route-found", [feeder]]]);
    // The upstairs cable still routes.
    expect(result.routes.map((r) => r.cableId)).toEqual([
      cableOf(plan, "chain-hop", boxOf("space-4", 2.5), "device-2"),
    ]);
  });
});

describe("route: Trunk proposal from a ground-floor board", () => {
  it("bundles Feeders rising from a ground-floor board into the attic Trunk area", async () => {
    // Two 10 × 6 m storeys; upstairs Wall zones are vertical only, so its cables cross the attic.
    let plan = (await createProject(createMemoryFolder(), { name: "House" })).plan;
    plan = applyEdit(plan, {
      type: "addLevel",
      level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 },
    });
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-1",
      faces: [...rect(0, 10000, 0, 6000), ...rect(-300, 10300, -300, 6300)],
    });
    plan = applyEdit(plan, {
      type: "addRoom",
      levelId: "level-1",
      point: { x: 5000, y: 3000 },
      name: "Hall",
    });
    plan = applyEdit(plan, {
      type: "addLevel",
      level: { name: "First", elevationMm: 3000, ceilingHeightMm: 2500 },
    });
    plan = applyEdit(plan, {
      type: "addWallFaces",
      levelId: "level-2",
      faces: [...rect(0, 10000, 0, 6000), ...rect(-300, 10300, -300, 6300)],
    });
    plan = applyEdit(plan, {
      type: "addRoom",
      levelId: "level-2",
      point: { x: 5000, y: 3000 },
      name: "Loft",
    });
    plan = {
      ...plan,
      spaces: plan.spaces.map((s) => (s.id === "space-4" ? { ...s, wallZoneMode: "vertical" as const } : s)),
    };
    plan = onFace(plan, "wall-face-4", 3000, "board"); // (0, 3000) downstairs
    plan = onFace(plan, "wall-face-10", 2500, "cooktop"); // (10000, 2500) upstairs
    plan = onFace(plan, "wall-face-10", 3500, "oven"); // (10000, 3500)
    plan = deepFreeze(
      applyEdit(plan, {
        type: "addAtticArea",
        levelId: "level-2",
        kind: "trunk",
        polygon: [
          { x: 1000, y: 5300 },
          { x: 9000, y: 5300 },
          { x: 9000, y: 5700 },
          { x: 1000, y: 5700 },
        ],
      }),
    );
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    // The proposal starts where the farthest cable rises onto the cable plane, and pulls both
    // direct cables 2.5 m aside into the Trunk area: about 2 × 8 m inside it.
    expect(result.summary.trunkLengthMm).toBeGreaterThanOrEqual(14000);
  });
});

describe("route: two Levels, shuffled", () => {
  it("gives the same stacked Drops, Ceiling runs and outdoor routes for shuffled input", async () => {
    let plan = onFace(await twoLevels(), "wall-face-4", 500, "board");
    plan = onFace(plan, "wall-face-10", 500);
    plan = ceiling(plan, "level-1", { x: 1000, y: 1500 });
    plan = ceiling(plan, "level-1", { x: 2000, y: 2200 });
    plan = deepFreeze(
      applyEdit(plan, {
        type: "addDevice",
        deviceType: "socket",
        mount: "exterior-wall",
        wallFaceId: "wall-face-5", // A's top Wall, outside
        offsetMm: 1300,
      }),
    );
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    const reversed: Plan = {
      ...plan,
      devices: [...plan.devices].reverse(),
      cables: [...plan.cables].reverse(),
      boxes: [...plan.boxes].reverse(),
      wallFaces: [...plan.wallFaces].reverse(),
      walls: [...plan.walls].reverse(),
      spaces: [...plan.spaces].reverse(),
      levels: [...plan.levels].reverse(),
    };
    expect(routed(reversed)).toEqual(result);
  });
});

describe("route: boxes on a Level under another one", () => {
  it("reaches a box the user placed beside a ground-floor Wall from that Wall's upper zone", async () => {
    let plan = onFace(await twoLevels(), "wall-face-4", 500, "board");
    plan = onFace(plan, "wall-face-2", 500);
    // The Box tool puts a room box 16 cm out from the face nearest the click, 30 cm below the ceiling.
    plan = deepFreeze(
      applyEdit(plan, { type: "addBox", spaceId: "space-2", position: { x: 160, y: 1000, z: 2400 } }),
    );
    const feeder = cableOf(plan, "feeder", "device-1", "box-1");
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    expect(routeLegsOf(result, feeder)).toEqual([
      "device-stub 0,2500,1400 → 0,2500,2400",
      "wall-zone 0,2500,2400 → 0,1000,2400",
      "device-stub 0,1000,2400 → 160,1000,2400",
    ]);
  });
});

describe("route: fp-03, two Levels", () => {
  /**
   * The Milestone 3 trace of docs/fp-03.png (the e2e fixture `houses/fp03.plan.json`): a ground
   * floor under a first floor with the attic, 60 devices, the board on the ground floor. Its
   * topology is the proposal over the default Circuit groups.
   */
  const fp03 = (): Plan => {
    const json = JSON.parse(
      readFileSync(new URL("../../app/e2e/fixtures/houses/fp03.plan.json", import.meta.url), "utf8"),
    );
    return deepFreeze(withTopology({ ...parseAnyPlan(json).plan, circuitGroups: defaultCircuitGroups() }));
  };

  it("routes every cable it can, upstairs and down, in under 3 s, the same for shuffled input", () => {
    const plan = fp03();
    const input = buildRoutingInput(plan);
    const started = performance.now();
    const result = route(input);
    const ms = performance.now() - started;
    expect(ms).toBeLessThan(3000);

    // The sockets and the dishwasher under windows route along the lower zone; only Bed 3's
    // light, which the trace put inside the Keep-out area, cannot be reached.
    const unrouted = result.warnings.map((w) => {
      expect(w.ruleId).toBe("no-route-found");
      const cable = plan.cables.find((c) => c.id === w.objectIds[0])!;
      return `${cable.from} → ${cable.to}`;
    });
    expect(unrouted).toEqual(["box:space-17:room-junction:1.5 → device-36"]);
    // With its own result as the previous routes, every Route is kept as it is.
    const again = route(input, result);
    expect([again.routes, again.routeLegs]).toEqual([result.routes, result.routeLegs]);
    // Feeders rise from the ground-floor board to the first floor's boxes through floor Drill points.
    const levelOf = new Map(input.terminals.map((t) => [t.id, t.levelId]));
    const upstairs = plan.cables.filter((c) => c.kind === "feeder" && levelOf.get(c.to) === "level-2");
    expect(upstairs.length).toBeGreaterThan(0);
    for (const c of upstairs) expect(result.routes.some((r) => r.cableId === c.id)).toBe(true);
    expect(result.drillPoints.some((d) => d.id.startsWith("drill:ceiling:level-1:"))).toBe(true);
    // Ground-floor ceiling lights are reached by Ceiling runs, straight out from a face, with no
    // ceiling Drill point.
    const light = plan.cables.find((c) => c.to === "device-21")!.id; // at (-3783, -1093)
    expect(routeLegsOf(result, light).at(-1)).toMatch(
      /^wall-zone .* → -3783,615,2400 → -3783,615,2700 → -3783,-1093,2700$/,
    );
    expect(holesOf(result, light)).not.toContain("drill:ceiling:level-1:-3783:-1093");

    const shuffled = {
      ...input,
      cables: [...input.cables].reverse(),
      terminals: [...input.terminals].reverse(),
      stretches: [...input.stretches].reverse(),
      levels: [...input.levels].reverse(),
    };
    expect(route(shuffled)).toEqual(result);
    const reversed: Plan = {
      ...plan,
      devices: [...plan.devices].reverse(),
      cables: [...plan.cables].reverse(),
      boxes: [...plan.boxes].reverse(),
      wallFaces: [...plan.wallFaces].reverse(),
      walls: [...plan.walls].reverse(),
      spaces: [...plan.spaces].reverse(),
      openings: [...plan.openings].reverse(),
      levels: [...plan.levels].reverse(),
    };
    expect(route(buildRoutingInput(reversed))).toEqual(result);
  }, 20_000);
});

describe("route: Ceiling runs", () => {
  it("reaches a ground-floor ceiling light straight out from the nearest face's upper zone, with no Drill point", async () => {
    let plan = onFace(await twoLevels(), "wall-face-4", 500, "board");
    plan = deepFreeze(ceiling(plan, "level-1", { x: 1000, y: 1500 })); // 1 m from A's left face
    const chain = cableOf(plan, "chain-hop", boxOf("space-2", 1.5), "device-2");
    const result = routed(plan);
    expect(result.warnings).toEqual([]);
    expect(routeLegsOf(result, chain)).toEqual(["wall-zone 0,1500,2400 → 0,1500,2700 → 1000,1500,2700"]);
    expect(holesOf(result, chain)).toEqual([]);
  });

  it("runs light to light across the ceiling with at most one bend", async () => {
    let plan = onFace(await twoLevels(), "wall-face-4", 500, "board");
    plan = ceiling(plan, "level-1", { x: 1000, y: 1500 });
    plan = deepFreeze(ceiling(plan, "level-1", { x: 2000, y: 2200 }));
    const hop = cableOf(plan, "chain-hop", "device-2", "device-3");
    const [only, ...rest] = routeLegsOf(routed(plan), hop);
    expect(rest).toEqual([]);
    expect([
      "wall-zone 1000,1500,2700 → 2000,1500,2700 → 2000,2200,2700",
      "wall-zone 1000,1500,2700 → 1000,2200,2700 → 2000,2200,2700",
    ]).toContain(only);
  });
});
