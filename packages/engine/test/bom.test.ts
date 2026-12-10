import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyEdit, boardOrder, bom, conductors, DEFAULT_BOM_SETTINGS, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The BOM's Cable section (PRD #256 stories 15–18, 23; spec "Bill of materials" → 1): a piece per
 * routed cable, routed length + 20 cm per box end + 1 m at the board, + 10 % waste; a type's total
 * rounds up to whole metres with a ring hint; unrouted cables are left out of every total.
 */

const load = (house: string): Plan =>
  deepFreeze(
    parseAnyPlan(
      JSON.parse(readFileSync(new URL(`./fixtures/m5/${house}-plan.json`, import.meta.url), "utf8")),
    ).plan,
  );
const sample = load("sample");

const FEEDER = "cable:circuit-1:feeder:device-1:box%3Aspace-2%3Aroom-junction%3A1.5:1";
const HOP = "cable:circuit-2:chain-hop:device-5:device-4:1";
const SWITCH = "cable:circuit-1:switch-cable:box%3Aspace-2%3Aroom-junction%3A1.5:device-3:1";

type Leg = { kind: Plan["routeLegs"][number]["kind"]; path: { x: number; y: number; z: number }[] };

/** The plan with one cable's route replaced by these legs (or removed, with none). */
function withRoute(plan: Plan, cableId: string, legs: readonly Leg[] | null): Plan {
  const route = plan.routes.find((r) => r.cableId === cableId)!;
  const others = plan.routeLegs.filter((l) => !route.legIds.includes(l.id));
  if (legs === null) return { ...plan, routes: plan.routes.filter((r) => r !== route), routeLegs: others };
  const newLegs = legs.map((l, i) => ({ id: `leg:test:${cableId}:${i + 1}`, routeId: route.id, ...l }));
  return {
    ...plan,
    routes: plan.routes.map((r) => (r === route ? { ...r, legIds: newLegs.map((l) => l.id) } : r)),
    routeLegs: [...others, ...newLegs],
  };
}

const straight = (kind: Leg["kind"], mm: number, z = 2950): Leg => ({
  kind,
  path: [
    { x: 0, y: 0, z },
    { x: mm, y: 0, z },
  ],
});
const pieceOf = (plan: Plan, cableId: string) => bom(plan).cable.pieces.find((p) => p.cableId === cableId);

describe("BOM: cable pieces", () => {
  it("a Feeder is its route + 1 m at the board + 20 cm at the box, + 10 % waste, to 0.1 m", () => {
    const plan = withRoute(sample, FEEDER, [straight("drop", 500, 2400), straight("attic", 4500)]);
    const piece = pieceOf(plan, FEEDER)!;
    expect(piece.routedMm).toBe(5000);
    expect(piece.slackMm).toBe(1200);
    expect(piece.wasteMm).toBeCloseTo(620);
    // 6.82 m is cut as 6.9 m: a piece rounds up to 0.1 m, so it is never short.
    expect(piece.lengthMm).toBe(6900);
    expect(piece).toMatchObject({
      circuitId: "circuit-1",
      kind: "feeder",
      from: "device-1",
      typeId: "nym-j-3x1.5",
    });
  });

  it("a chain hop is its own piece with 20 cm at both ends", () => {
    const plan = withRoute(sample, HOP, [straight("wall-zone", 3000, 2400)]);
    const piece = pieceOf(plan, HOP)!;
    expect(piece.slackMm).toBe(400);
    // (3 + 0.4) × 1.1 = 3.74 m → 3.8 m.
    expect(piece.lengthMm).toBe(3800);
  });

  it("a Device stub adds no extra: it is already in the routed length", () => {
    const plan = withRoute(sample, SWITCH, [
      straight("wall-zone", 2000, 2400),
      straight("device-stub", 1150, 1250),
    ]);
    const piece = pieceOf(plan, SWITCH)!;
    expect(piece.routedMm).toBe(3150);
    expect(piece.slackMm).toBe(400);
    // (3.15 + 0.4) × 1.1 = 3.905 m → 4.0 m.
    expect(piece.lengthMm).toBe(4000);
  });

  it("follows the project's BOM settings", () => {
    const plan = applyEdit(withRoute(sample, HOP, [straight("wall-zone", 3000, 2400)]), {
      type: "setBomSettings",
      bomSettings: { boxSlackMm: 500, cableWastePercent: 0 },
    });
    // 3 + 0.5 + 0.5, no waste.
    expect(pieceOf(plan, HOP)!.lengthMm).toBe(4000);
    expect(bom(plan).settings).toEqual({ ...DEFAULT_BOM_SETTINGS, boxSlackMm: 500, cableWastePercent: 0 });
  });

  it("refuses BOM settings below zero", () => {
    expect(() => applyEdit(sample, { type: "setBomSettings", bomSettings: { boardSlackMm: -1 } })).toThrow();
  });
});

describe("BOM: totals per type", () => {
  it("rounds a type's total up to whole metres and gives the ring hint from its sold length", () => {
    const result = bom(sample);
    for (const type of result.cable.types) {
      const sum = type.pieces.reduce((s, p) => s + p.lengthMm, 0);
      expect(type.metres).toBe(Math.ceil(sum / 1000 - 1e-9));
      expect(type.rings * type.soldLengthM + type.cutM).toBe(type.metres);
      expect(type.cutM).toBeLessThan(type.soldLengthM);
    }
    expect(result.cable.totalM).toBe(result.cable.types.reduce((s, t) => s + t.metres, 0));
  });

  it("buys a 106 m total as 1 × 100 m ring + 6 m cut, and 9 m as a 9 m cut", () => {
    // Every 3×1.5 cable but the Feeder unrouted, the Feeder 95 m: (95 + 1.2) × 1.1 = 105.82 → 106 m.
    let plan = sample;
    for (const c of sample.cables)
      if (c.type === "nym-j-3x1.5" && c.id !== FEEDER) plan = withRoute(plan, c.id, null);
    plan = withRoute(plan, FEEDER, [straight("attic", 95_000)]);
    const type = bom(plan).cable.types.find((t) => t.typeId === "nym-j-3x1.5")!;
    expect(type).toMatchObject({
      metres: 106,
      rings: 1,
      cutM: 6,
      soldLengthM: 100,
      name: "MBCu (NYM-J) 3×1.5",
    });
    expect(type.pieces.map((p) => p.cableId)).toEqual([FEEDER]);

    plan = withRoute(plan, FEEDER, [straight("attic", 6900)]);
    // (6.9 + 1.2) × 1.1 = 8.91 → 9.0 → 9 m.
    expect(bom(plan).cable.types.find((t) => t.typeId === "nym-j-3x1.5")).toMatchObject({
      metres: 9,
      rings: 0,
      cutM: 9,
    });
  });

  it("lists types Sheathed first, by Cross-section, then cores", () => {
    const names = bom(sample).cable.types.map((t) => t.name);
    expect(names).toEqual([
      "MBCu (NYM-J) 3×1.5",
      "MBCu (NYM-J) 5×1.5",
      "MBCu (NYM-J) 7×1.5",
      "MBCu (NYM-J) 3×2.5",
      "MBCu (NYM-J) 5×2.5",
      "MBCu (NYM-J) 3×4",
    ]);
  });

  it("matches the sample house hand count's pieces per size", () => {
    const counts = Object.fromEntries(
      bom(sample).cable.types.map((t) => [t.name.replace("MBCu (NYM-J) ", ""), t.pieces.length]),
    );
    expect(counts).toEqual({ "3×1.5": 15, "5×1.5": 8, "7×1.5": 1, "3×2.5": 22, "5×2.5": 1, "3×4": 1 });
  });
});

describe("BOM: unrouted cables", () => {
  it("leaves a cable with no route out of every total and lists it", () => {
    const plan = withRoute(sample, FEEDER, null);
    const before = bom(sample);
    const after = bom(plan);
    expect(after.cableCount).toBe(sample.cables.length);
    expect(after.unrouted).toEqual([
      {
        cableId: FEEDER,
        circuitId: "circuit-1",
        kind: "feeder",
        from: "device-1",
        to: "box:space-2:room-junction:1.5",
      },
    ]);
    expect(after.cable.pieces.some((p) => p.cableId === FEEDER)).toBe(false);
    expect(after.cable.pieces).toHaveLength(before.cable.pieces.length - 1);
    const lost = before.cable.pieces.find((p) => p.cableId === FEEDER)!.lengthMm;
    const sum = (b: typeof before) => b.cable.pieces.reduce((s, p) => s + p.lengthMm, 0);
    expect(sum(after)).toBe(sum(before) - lost);
    expect(before.unrouted).toEqual([]);
  });

  it("leaves an unrouted cable's conductors out of the Wagos and its ends out of the boxes", () => {
    // S3's hop from the second socket (device-5) back to the first (device-4) loses its route: the
    // first socket is no longer mid-chain, so its Deep box (3 × Wago-3) becomes a Device box.
    const plan = withRoute(sample, HOP, null);
    const before = bom(sample);
    const after = bom(plan);
    const hop = new Set((conductors(sample).get(HOP) ?? []).map((c) => c.id));
    expect(hop.size).toBeGreaterThan(0);
    const listed = (b: typeof before) =>
      b.joints.perBox.flatMap((box) => box.lines.flatMap((l) => l.joints.flatMap((j) => j.conductorIds)));
    expect(listed(before).some((id) => hop.has(id))).toBe(true);
    expect(listed(after).some((id) => hop.has(id))).toBe(false);
    expect(after.joints.wagos).toEqual({ ...before.joints.wagos, 3: before.joints.wagos[3] - 3 });
    const boxes = (b: typeof before) => Object.fromEntries(b.devices.boxes.map((x) => [x.kind, x.count]));
    expect(boxes(after)).toEqual({
      ...boxes(before),
      deep: boxes(before).deep! - 1,
      device: boxes(before).device! + 1,
    });
  });

  it("leaves out a Room junction box that no routed cable reaches", () => {
    const box = "box:space-2:room-junction:1.5";
    const plan = sample.cables
      .filter((c) => c.from === box || c.to === box)
      .reduce((p, c) => withRoute(p, c.id, null), sample);
    const count = (p: Plan) => bom(p).devices.boxes.find((b) => b.kind === "room-junction")!.count;
    expect(count(plan)).toBe(count(sample) - 1);
    expect(bom(plan).joints.perBox.some((b) => b.boxId === box)).toBe(false);
  });
});

describe("BOM: determinism", () => {
  it("is the same computed twice and from shuffled input", () => {
    const shuffled: Plan = {
      ...sample,
      cables: [...sample.cables].reverse(),
      routes: [...sample.routes].reverse(),
      routeLegs: [...sample.routeLegs].reverse(),
      circuits: [...sample.circuits].reverse(),
      devices: [...sample.devices].reverse(),
      catalog: { ...sample.catalog, cableTypes: [...sample.catalog.cableTypes].reverse() },
    };
    const once = bom(sample);
    expect(bom(structuredClone(sample))).toEqual(once);
    expect(bom(shuffled)).toEqual(once);
  });

  it("orders pieces by Circuit in board order (L, S, D), then cable kind", () => {
    const pieces = bom(sample).cable.pieces;
    const circuits = [...new Set(pieces.map((p) => p.circuitId))];
    expect(circuits).toEqual(
      boardOrder(sample)
        .map((c) => c.id)
        .filter((id) => circuits.includes(id)),
    );
    expect(pieces[0]!.kind).toBe("feeder");
  });
});
