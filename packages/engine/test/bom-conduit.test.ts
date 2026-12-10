import { describe, expect, it } from "vitest";
import { defaultCatalog } from "../src/defaults.ts";
import { applyEdit, bom, fitConduit, type Plan } from "../src/index.ts";
import { at, attic, drop, FEEDER, HUB, load, onlyRoutes, SWITCH } from "./bom-routes.ts";

/*
 * Conduit (PRD #256 stories 28–30; docs/reference/conduit-fill.md): the smallest catalog Conduit
 * whose inner area holds the Segment's cables within the fill limit for their count, the grade by
 * place, adjacent same-size Segments as one piece, and metres + waste + sticks per diameter.
 */

const conduits = defaultCatalog().conduitTypes;
const LIMITS = { one: 53, two: 31, threePlus: 40 };
const ofDuty = (duty: string) => conduits.filter((c) => c.duty === duty);

describe("Conduit fill", () => {
  it("takes the smallest size whose fill is within the limit for the count", () => {
    // One 3×1.5 (8.5 mm): 57 mm² in MÜ II 16 (13.7 mm, 147 mm²) = 38 %, limit 53 %.
    expect(fitConduit([8.5], ofDuty("light"), LIMITS)).toMatchObject({
      typeId: "mu2-16",
      count: 1,
      limitPercent: 53,
    });
    expect(fitConduit([8.5], ofDuty("light"), LIMITS)!.fillPercent).toBeCloseTo(38.5, 1);
    // Two 3×1.5: 113 mm² is 48 % of MÜ II 20 (238 mm²), over 31 %; MÜ II 25 (384 mm²) is 30 %.
    expect(fitConduit([8.5, 8.5], ofDuty("light"), LIMITS)).toMatchObject({
      typeId: "mu2-25",
      limitPercent: 31,
    });
    // Four 3×2.5 + two 3×1.5 (9.7, 8.5 mm): 409 mm² needs 1022 mm² at 40 %: MÜ I 40 (984) is too small.
    const big = fitConduit([9.7, 9.7, 9.7, 9.7, 8.5, 8.5], ofDuty("medium"), LIMITS)!;
    expect(big).toMatchObject({ typeId: "mu1-50", count: 1, limitPercent: 40 });
    expect(big.areaMm2).toBeCloseTo(409, 0);
    expect(big.fillPercent).toBeCloseTo(26.5, 1);
  });

  it("over the largest size: the fewest Conduits first, then the smallest size for that count", () => {
    // 14 × 3×2.5: 1034 mm², over 40 % of MÜ I 50 (1541 mm² → 616); two of 7 each fit MÜ I 50 at 34 %.
    const fit = fitConduit(Array(14).fill(9.7), ofDuty("medium"), LIMITS)!;
    expect(fit).toMatchObject({ typeId: "mu1-50", count: 2, limitPercent: 40 });
    expect(fit.fillPercent).toBeCloseTo(33.6, 1);
    // 10 × 3×2.5 (739 mm²) in two: 5 each = 369 mm², within 40 % of MÜ I 40 (984 mm²): "2 × 40, fill 38 %".
    const two = fitConduit(Array(10).fill(9.7), ofDuty("medium"), LIMITS)!;
    expect(two).toMatchObject({ typeId: "mu1-40", count: 2 });
    expect(two.fillPercent).toBeCloseTo(37.5, 1);
    // The area beside the fill is the fullest Conduit's share, so "369 mm² · 38 % of 984 mm²" adds up.
    expect(two.areaMm2).toBeCloseTo(369, 0);
    // 18 × 3×2.5: two of 9 (665 mm²) are over 616 mm², so three of 6.
    expect(fitConduit(Array(18).fill(9.7), ofDuty("medium"), LIMITS)).toMatchObject({
      typeId: "mu1-50",
      count: 3,
    });
  });

  it("follows the limits it is given", () => {
    expect(fitConduit([8.5], ofDuty("light"), { ...LIMITS, one: 30 })).toMatchObject({ typeId: "mu2-20" });
  });

  it("finds nothing when the catalog has no size of that grade", () => {
    expect(fitConduit([8.5], [], LIMITS)).toBeNull();
  });
});

describe("Conduit per Segment and to buy", () => {
  const sample = load("sample");
  // The Feeder up the Living wall, the Hub link beside it in the attic, the 5-core switch cable joining.
  const plan = onlyRoutes(sample, {
    [FEEDER]: [drop(-5000, -5000, 2400), attic(at(-5000, -5000), at(-1000, -5000))],
    [HUB]: [attic(at(-5000, -5000), at(-1000, -5000))],
    [SWITCH]: [attic(at(-3000, -5000), at(-1000, -5000))],
  });
  const conduitOf = (p: Plan) =>
    bom(p).segments.segments.map((s) => [s.kind, s.conduit?.typeId, s.conduit?.count]);

  it("gives attic runs MÜ I and Drops MÜ II, or MÜ III when the project chooses it", () => {
    // 2 × 3×1.5 (113 mm²) is 31.6 % of MÜ I 25: over 31 %, so 32; with the 5×1.5, 31 % of 32 (limit 40 %).
    expect(conduitOf(plan)).toEqual([
      ["attic", "mu1-32", 1],
      ["attic", "mu1-32", 1],
      ["drop", "mu2-16", 1],
    ]);
    const mu3 = applyEdit(plan, { type: "setBomSettings", bomSettings: { wallConduitDuty: "very-light" } });
    expect(conduitOf(mu3)[2]).toEqual(["drop", "mu3-13.5", 1]);
    const atticMu2 = applyEdit(plan, { type: "setBomSettings", bomSettings: { atticConduitDuty: "light" } });
    // MÜ II has the bigger bore: 2 × 3×1.5 is 29.6 % of MÜ II 25.
    expect(conduitOf(atticMu2)[0]).toEqual(["attic", "mu2-25", 1]);
  });

  it("lays adjacent Segments of one size as one Conduit piece, and each Drop as its own", () => {
    expect(bom(plan).conduit.pieces.map((p) => [p.typeId, p.segments, p.lengthMm])).toEqual([
      ["mu1-32", [1, 2], 4000],
      ["mu2-16", [3], 550],
    ]);
  });

  it("buys metres per diameter with Conduit waste, in whole sticks", () => {
    expect(bom(plan).conduit.types).toEqual([
      // 0.55 m + 10 % → 1 m: one 3 m stick.
      expect.objectContaining({ typeId: "mu2-16", name: "MÜ II 16", metres: 1, sticks: 1, segments: 1 }),
      // 4 m + 10 % = 4.4 → 5 m: two 3 m sticks.
      expect.objectContaining({
        typeId: "mu1-32",
        name: "MÜ I 32",
        metres: 5,
        sticks: 2,
        segments: 2,
        pieces: 1,
      }),
    ]);
    expect(bom(plan).conduit.totalM).toBe(6);
    const noWaste = applyEdit(plan, { type: "setBomSettings", bomSettings: { conduitWastePercent: 0 } });
    expect(bom(noWaste).conduit.types[1]).toMatchObject({ metres: 4, sticks: 2 });
  });

  it("fills with each wire of Single cores as a round item of its own", () => {
    const single = applyEdit(plan, { type: "setSingleCores", cableId: FEEDER, on: true });
    const dropFit = bom(single).segments.segments[2]!.conduit!;
    // L, N, PE as three 2.8 mm wires: 18.5 mm² in MÜ II 16 (147 mm²) = 12.5 %, limit 40 % for 3.
    expect(dropFit).toMatchObject({ typeId: "mu2-16", wires: 3, limitPercent: 40 });
    expect(dropFit.fillPercent).toBeCloseTo(12.5, 1);
    expect(bom(single).segments.segments[2]!.cables).toEqual([{ typeId: "h07v-u-1.5", cables: 1, wires: 3 }]);
  });

  it("refuses a fill limit over 100 %", () => {
    expect(() =>
      applyEdit(plan, { type: "setBomSettings", bomSettings: { fillLimitOnePercent: 120 } }),
    ).toThrow();
  });
});
