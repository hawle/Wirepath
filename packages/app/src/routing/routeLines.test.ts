import type { Plan } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { routeLines } from "./routeLines.ts";

type P3 = { x: number; y: number; z: number };
const at = (x: number, y: number, z = 2950): P3 => ({ x, y, z });

/** A Plan with just what the Routes layer reads: two Levels, cables, their Routes and Route legs. */
function planWith(
  routes: { cable: string; circuit: string; routeLegs: { kind: string; path: P3[] }[] }[],
): Plan {
  return {
    levels: [
      { id: "level-1", elevationMm: 0 },
      { id: "level-2", elevationMm: 3000 },
    ],
    circuits: [],
    cables: routes.map((r) => ({ id: r.cable, circuitId: r.circuit })),
    routes: routes.map((r) => ({
      id: `route:${r.cable}`,
      cableId: r.cable,
      legIds: r.routeLegs.map((_, i) => `leg:${r.cable}:${i}`),
      waypointIds: [],
    })),
    routeLegs: routes.flatMap((r) =>
      r.routeLegs.map((s, i) => ({ id: `leg:${r.cable}:${i}`, routeId: `route:${r.cable}`, ...s })),
    ),
  } as unknown as Plan;
}

const simple = (lines: ReturnType<typeof routeLines>) =>
  lines.map((l) => `${l.kind} ${l.cableId} ${l.a.x},${l.a.y}-${l.b.x},${l.b.y} ${l.slot}/${l.count}`).sort();

describe("the Routes layer's lines", () => {
  it("puts cables that share a run side by side, even when one path has a bend point there and the other not", () => {
    const plan = planWith([
      {
        cable: "cable-a",
        circuit: "circuit-1",
        routeLegs: [{ kind: "attic", path: [at(0, 0), at(2000, 0)] }],
      },
      {
        cable: "cable-b",
        circuit: "circuit-2",
        routeLegs: [{ kind: "attic", path: [at(0, 0), at(1000, 0), at(1000, 500)] }],
      },
    ]);
    expect(simple(routeLines(plan, "level-1"))).toEqual([
      "attic cable-a 0,0-1000,0 0/2",
      "attic cable-a 1000,0-2000,0 0/1",
      "attic cable-b 0,0-1000,0 1/2",
      "attic cable-b 1000,0-1000,500 0/1",
    ]);
  });

  it("draws wall-zone runs as wall lines and leaves out what has no length on the plan (Drops, Device stubs)", () => {
    const plan = planWith([
      {
        cable: "cable-a",
        circuit: "circuit-1",
        routeLegs: [
          { kind: "drop", path: [at(0, 0), at(0, 0, 2400)] },
          { kind: "wall-zone", path: [at(0, 0, 2400), at(0, 800, 2400)] },
          { kind: "device-stub", path: [at(0, 800, 2400), at(0, 800, 300)] },
        ],
      },
    ]);
    expect(simple(routeLines(plan, "level-1"))).toEqual(["wall cable-a 0,0-0,800 0/1"]);
  });

  it("draws only the runs on the shown Level", () => {
    const plan = planWith([
      {
        cable: "cable-a",
        circuit: "circuit-1",
        routeLegs: [{ kind: "attic", path: [at(0, 0), at(900, 0)] }],
      },
      {
        cable: "cable-b",
        circuit: "circuit-1",
        routeLegs: [{ kind: "attic", path: [at(0, 0, 5950), at(900, 0, 5950)] }],
      },
    ]);
    expect(simple(routeLines(plan, "level-1"))).toEqual(["attic cable-a 0,0-900,0 0/1"]);
    expect(simple(routeLines(plan, "level-2"))).toEqual(["attic cable-b 0,0-900,0 0/1"]);
  });
});
