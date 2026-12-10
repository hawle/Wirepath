import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voltageDrop, voltageDrops, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * A Circuit's voltage drop (PRD #256 stories 58, 59, 38): Annex G with cos φ = 1, no reactance,
 * b = 2 on 1 phase and 1 on 3, I_B the assessed current, L = route + slack (no waste), the
 * Upstream drop added before the limit. The worked example is docs/research/voltage-drop-protection.md §1.5.
 */

const sample = deepFreeze(
  parseAnyPlan(JSON.parse(readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8")))
    .plan,
);

/** The plan with a Circuit's cables each routed as one straight leg of the length `lengthOf` names (null: no route). */
function routedAs(plan: Plan, circuitId: string, lengthOf: (c: Plan["cables"][number]) => number | null) {
  let next = plan;
  for (const cable of plan.cables.filter((c) => c.circuitId === circuitId)) {
    const mm = lengthOf(cable);
    const route = next.routes.find((r) => r.cableId === cable.id);
    const others = next.routeLegs.filter((l) => route === undefined || !route.legIds.includes(l.id));
    if (mm === null) {
      next = { ...next, routes: next.routes.filter((r) => r !== route), routeLegs: others };
      continue;
    }
    const leg = {
      id: `leg:test:${cable.id}`,
      routeId: route!.id,
      kind: "attic" as const,
      path: [
        { x: 0, y: 0, z: 2950 },
        { x: mm, y: 0, z: 2950 },
      ],
    };
    next = {
      ...next,
      routes: next.routes.map((r) => (r === route ? { ...r, legIds: [leg.id] } : r)),
      routeLegs: [...others, leg],
    };
  }
  return next;
}

/** S3, 2.5 mm²: board → box (20 m) → socket (5 m) → socket (3 m) = 28 m of route + 2 m of slack. */
const SOCKET_WAY = (c: Plan["cables"][number]) =>
  c.from === "device-1" ? 20000 : c.to === "device-5" ? 5000 : 3000;

/** The research example: 6000 W of Design load on a sockets Circuit (Diversity 0.5) is 3000 W assessed. */
function researchExample(): Plan {
  const routed = routedAs(sample, "circuit-2", SOCKET_WAY);
  return {
    ...routed,
    devices: routed.devices.map((d) =>
      d.id === "device-4" ? { ...d, designLoadW: 6000 } : d.id === "device-5" ? { ...d, designLoadW: 0 } : d,
    ),
  };
}

const withOverrides = (plan: Plan, overrides: Record<string, number>): Plan => ({
  ...plan,
  ruleSet: { ...plan.ruleSet, overrides: { ...plan.ruleSet.overrides, ...overrides } },
});

describe("voltageDrop", () => {
  it("is the research example: 2.5 mm², 30 m, 13.0 A is 3.06 % + 1 % = 4.06 %, a pass at 5 %", () => {
    const drop = voltageDrop(researchExample(), "circuit-2")!;
    expect(drop.crossSectionMm2).toBe(2.5);
    expect(drop.b).toBe(2);
    expect(drop.resistanceMohmPerM).toBeCloseTo(9, 9);
    expect(drop.lengthMm).toBe(30000);
    expect(drop.farthestDeviceId).toBe("device-4");
    expect(drop.currentA).toBeCloseTo(13.04, 2);
    expect(drop.dropV).toBeCloseTo(7.04, 2);
    expect(drop.dropPercent).toBeCloseTo(3.06, 2);
    expect(drop.upstreamPercent).toBe(1);
    expect(drop.totalPercent).toBeCloseTo(4.06, 2);
    expect(drop.limitPercent).toBe(5);
    expect(drop.limitKind).toBe("other");
    expect(drop.over).toBe(false);
  });

  it("counts slack (box per box end, board at the board) but not waste", () => {
    const base = researchExample();
    // 28 m of route + board slack 1 m + 5 box ends × 0.2 m = 30 m.
    expect(voltageDrop(base, "circuit-2")!.lengthMm).toBe(30000);
    const noWaste = { ...base, bomSettings: { ...base.bomSettings, cableWastePercent: 50 } };
    expect(voltageDrop(noWaste, "circuit-2")!.lengthMm).toBe(30000);
    const moreSlack = { ...base, bomSettings: { ...base.bomSettings, boardSlackMm: 3000, boxSlackMm: 500 } };
    // 28 m + 3 m + 5 box ends × 0.5 m
    expect(voltageDrop(moreSlack, "circuit-2")!.lengthMm).toBe(28000 + 3000 + 5 * 500);
  });

  it("goes over its limit once the drop and the Upstream drop pass 5 %", () => {
    const plan = withOverrides(researchExample(), { upstreamDropPercent: 2 });
    const drop = voltageDrop(plan, "circuit-2")!;
    expect(drop.totalPercent).toBeCloseTo(5.06, 2);
    expect(drop.over).toBe(true);
    expect(
      voltageDrop(withOverrides(plan, { "voltage-drop.maxDropPercentOther": 6 }), "circuit-2")!.over,
    ).toBe(false);
  });

  it("limits a lights Circuit at 3 %", () => {
    // L2: 1.5 mm², three 60 W lights and two switches; a 600 m feeder is over 3 %.
    const plan = routedAs(sample, "circuit-1", (c) => (c.kind === "feeder" ? 600000 : 1000));
    const drop = voltageDrop(plan, "circuit-1")!;
    expect(drop.limitKind).toBe("lights");
    expect(drop.limitPercent).toBe(3);
    expect(drop.over).toBe(true);
    expect(
      voltageDrop(withOverrides(plan, { "voltage-drop.maxDropPercentLighting": 90 }), "circuit-1")!.over,
    ).toBe(false);
  });

  it("uses b = 1 and the per-phase current P / (3 · 230) on a 3-phase Circuit", () => {
    // The oven's Circuit D1 becomes a cooktop (7200 W, 3-phase) on 2.5 mm²: 20 m of route, 1.2 m of slack.
    const swapped: Plan = {
      ...sample,
      devices: sample.devices.map((d) => (d.id === "device-8" ? { ...d, type: "cooktop" } : d)),
    };
    const plan = routedAs(swapped, "circuit-4", () => 20000);
    const drop = voltageDrop(plan, "circuit-4")!;
    expect(drop.b).toBe(1);
    expect(drop.currentA).toBeCloseTo(7200 / (3 * 230), 6);
    expect(drop.lengthMm).toBe(21200);
    expect(drop.dropPercent).toBeCloseTo((100 * 9e-3 * 21.2 * (7200 / 690)) / 230, 6);
  });

  it("skips a load whose way has an unrouted cable and computes from the routed ones", () => {
    const plan = routedAs(researchExample(), "circuit-2", (c) =>
      c.to === "device-4" ? null : SOCKET_WAY(c),
    );
    const drop = voltageDrop(plan, "circuit-2")!;
    // device-5: 20 m + 1.2 m slack (board, box) + 5 m + 0.4 m (box, socket).
    expect(drop).toMatchObject({ lengthMm: 26600, farthestDeviceId: "device-5" });
    expect(drop.dropPercent).toBeCloseTo((100 * 2 * 9e-3 * 26.6 * (3000 / 230)) / 230, 6);
  });

  it("is not checked while nothing on the Circuit is routed", () => {
    const plan = routedAs(researchExample(), "circuit-2", () => null);
    const drop = voltageDrop(plan, "circuit-2")!;
    expect(drop).toMatchObject({
      lengthMm: null,
      dropV: null,
      dropPercent: null,
      totalPercent: null,
      over: false,
    });
    expect(drop.currentA).toBeCloseTo(13.04, 2);
  });

  it("has one entry per Circuit, the same from shuffled cables, and undefined for no Circuit", () => {
    const plan = researchExample();
    const all = voltageDrops(plan);
    expect([...all.keys()].sort()).toEqual(plan.circuits.map((c) => c.id).sort());
    const shuffled: Plan = {
      ...plan,
      cables: [...plan.cables].reverse(),
      routes: [...plan.routes].reverse(),
      circuits: [...plan.circuits].reverse(),
    };
    expect([...voltageDrops(shuffled)].sort()).toEqual([...all].sort());
    expect(voltageDrops(plan)).toBe(all);
    expect(voltageDrop(plan, "circuit-99")).toBeUndefined();
  });
});
