import { describe, expect, it } from "vitest";
import { applyEdit, bom, buildRoutingInput, DRILL_KINDS, route, type Plan } from "../src/index.ts";
import { at, attic, drop, HUB, load, onlyRoutes, SWITCH } from "./bom-routes.ts";

/*
 * Drill points (PRD #256 story 22; spec "Bill of materials" → Drill points): the holes the saved
 * routes drill, merged where several cables pass one hole, each with a kind (ceiling, partition
 * wall, exterior wall) and the drill size, the outer Ø of the Conduit through the hole + 10 mm.
 */

const HOUSES = ["sample", "fp01", "fp02", "fp03"] as const;

describe("Drill points: from the route paths", () => {
  for (const house of HOUSES) {
    it(`${house}: the same holes with the same cables as the router's result`, () => {
      const plan = load(house);
      const expected = route(buildRoutingInput(plan)).drillPoints;
      const got = bom(plan).drills.points;
      expect(got.map((d) => [d.id, d.cableIds])).toEqual(expected.map((d) => [d.id, d.cableIds]));
      expect(got.length).toBeGreaterThan(0);
    }, 30_000);
  }
});

describe("Drill points: kind and drill size", () => {
  const sample = load("sample");
  const HOLE = "drill:ceiling:level-1:776:-2815";

  it("a Drop up through a ceiling hole is a ceiling Drill point, drilled at the Conduit's outer Ø + 10 mm", () => {
    const plan = onlyRoutes(sample, {
      [SWITCH]: [drop(776, -2815, 2400), attic(at(776, -2815), at(900, -2815))],
    });
    const { points, rows, totalHoles } = bom(plan).drills;
    // One 3×1.5 in a MÜ II 16 (outer Ø 16): a Ø 26 drill.
    expect(points).toMatchObject([
      { id: HOLE, kind: "ceiling", surfaceId: "level-1", cableIds: [SWITCH], holes: 1, drillMm: 26 },
    ]);
    expect(rows).toEqual([{ kind: "ceiling", drillMm: 26, holes: 1, points: 1 }]);
    expect(totalHoles).toBe(1);
  });

  it("a Drop that only ends at the ceiling passes no hole", () => {
    const plan = onlyRoutes(sample, { [SWITCH]: [drop(776, -2815, 2400, 2700)] });
    expect(bom(plan).drills.points).toEqual([]);
    expect(bom(plan).drills.rows).toEqual([]);
  });

  it("merges the cables through one hole into one point sized for their Conduit", () => {
    const plan = onlyRoutes(sample, {
      [SWITCH]: [drop(776, -2815, 2400), attic(at(776, -2815), at(900, -2815))],
      [HUB]: [drop(776, -2815, 2400), attic(at(776, -2815), at(900, -2815), at(900, -2000))],
    });
    const { points } = bom(plan).drills;
    expect(points).toHaveLength(1);
    expect(points[0]!.cableIds).toEqual([HUB, SWITCH].sort());
    const segment = bom(plan).segments.segments.find((s) => s.number === points[0]!.segment)!;
    expect(segment.kind).toBe("drop");
    expect(points[0]!.drillMm).toBe(Math.ceil(segment.conduit!.outerDiameterMm + 10));
    expect(points[0]!.holes).toBe(segment.conduit!.count);
  });

  it("a Wall hole with two Conduits side by side is two holes of one size at one Drill point", () => {
    const { rows } = bom(sample).drills;
    expect(rows).toContainEqual({ kind: "partition-wall", drillMm: 50, holes: 2, points: 1 });
  });

  // The kind follows the Wall the hole goes through, not the leg that passes it: an exterior Wall
  // (one of its faces is an outer face) and a partition Wall, each passed by a Wall zone leg and by a Device stub.
  for (const legKind of ["wall-zone", "device-stub"] as const) {
    it(`a ${legKind} leg through an exterior Wall hole is an exterior-wall hole, through a partition Wall hole a partition-wall hole`, () => {
      const points = bom(sample).drills.points;
      const through = (kind: string) => points.find((p) => p.kind === kind)!;
      for (const [kind, hole] of [
        ["exterior-wall", through("exterior-wall")],
        ["partition-wall", through("partition-wall")],
      ] as const) {
        const { x, y, z } = hole.position;
        const plan = onlyRoutes(sample, {
          [SWITCH]: [
            {
              kind: legKind,
              path: [
                { x: x - 50, y, z },
                { x: x + 50, y, z },
              ],
            },
          ],
        });
        expect(bom(plan).drills.points, `${kind} by ${legKind}`).toMatchObject([{ id: hole.id, kind }]);
      }
    });
  }

  it("a hole no catalog Conduit fits has no size, and still counts as one hole to drill", () => {
    const plan = onlyRoutes(
      { ...sample, catalog: { ...sample.catalog, conduitTypes: [] } },
      { [SWITCH]: [drop(776, -2815, 2400), attic(at(776, -2815), at(900, -2815))] },
    );
    const { points, rows, totalHoles } = bom(plan).drills;
    expect(points).toMatchObject([{ id: HOLE, kind: "ceiling", holes: 0, drillMm: null }]);
    expect(rows).toEqual([{ kind: "ceiling", drillMm: null, holes: 1, points: 1 }]);
    expect(totalHoles).toBe(1);
  });

  for (const house of HOUSES) {
    it(`${house}: every hole is sized by the Conduit of the Segment of its kind through it`, () => {
      const result = bom(load(house));
      const kinds = { ceiling: ["drop"], "partition-wall": ["wall-zone"], "exterior-wall": ["device-stub"] };
      for (const p of result.drills.points) {
        const segment = result.segments.segments.find((s) => s.number === p.segment)!;
        expect(kinds[p.kind]).toContain(segment.kind);
        expect(segment.conduit).not.toBeNull();
        expect(p.drillMm).toBe(Math.ceil(segment.conduit!.outerDiameterMm + 10));
        expect(p.holes).toBe(segment.conduit!.count);
      }
      const kindsSeen = new Set(result.drills.points.map((p) => p.kind));
      expect(kindsSeen).toContain("ceiling");
      expect(kindsSeen).toContain("partition-wall");
      expect(kindsSeen).toContain("exterior-wall");
      // Rows add up to the holes, by kind in BOM order then size.
      expect(result.drills.rows.reduce((s, r) => s + r.holes, 0)).toBe(result.drills.totalHoles);
      expect(result.drills.rows.reduce((s, r) => s + r.points, 0)).toBe(result.drills.points.length);
      const order = result.drills.rows.map((r) => [DRILL_KINDS.indexOf(r.kind), r.drillMm!]);
      expect(order).toEqual([...order].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!));
    });
  }
});

describe("Drill points: deterministic", () => {
  for (const house of HOUSES) {
    it(`${house}: the same result twice and from shuffled input`, () => {
      const plan = load(house);
      const shuffled: Plan = {
        ...plan,
        routes: [...plan.routes].reverse(),
        routeLegs: [...plan.routeLegs].reverse().map((l) => ({ ...l })),
        cables: [...plan.cables].reverse(),
        circuits: [...plan.circuits].reverse(),
      };
      expect(bom(shuffled).drills).toEqual(bom(plan).drills);
      expect(bom({ ...plan }).drills).toEqual(bom(plan).drills);
    });
  }
});

describe("Drill points: the graph kept from the BOM before", () => {
  it("gives what a fresh build gives, after a Cross-section edit that moves or renames junction boxes", () => {
    const before = load("fp03");
    const other = load("sample");
    for (const circuit of before.circuits.filter((c) => c.crossSectionMm2 === 1.5)) {
      const after = applyEdit(before, {
        type: "setCircuitCrossSection",
        circuitId: circuit.id,
        crossSectionMm2: 2.5,
      });
      // Built fresh: the last graph is another house's.
      bom({ ...other });
      const fresh = bom({ ...after }).drills;
      // Built after the Plan before the edit, whose graph may be kept (same building, boxes renamed).
      bom({ ...before });
      expect(bom({ ...after }).drills).toEqual(fresh);
    }
  });
});
