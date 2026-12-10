import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { circuitLength, circuitLengths, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * A Circuit's routed length to its farthest device (PRD #256 stories 38–39): the Circuits card and
 * Inspector show it, and voltage drop reads it. The sum of the routed cables from the board to each
 * device the Circuit feeds (switches are not loads), the longest of them; unknown while a cable on
 * that way has no route.
 */

const sample = deepFreeze(
  parseAnyPlan(JSON.parse(readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8")))
    .plan,
);

const BOX2 = "box:space-2:room-junction:1.5";
const BOX4 = "box:space-4:room-junction:1.5";

/** The plan with each of a Circuit's cables (by `from -> to`) routed as one straight leg of `mm`. */
function routedAs(plan: Plan, circuitId: string, lengths: Record<string, number | null>): Plan {
  let next = plan;
  for (const cable of plan.cables.filter((c) => c.circuitId === circuitId)) {
    const mm = lengths[`${cable.from} -> ${cable.to}`];
    if (mm === undefined) throw new Error(`no length for ${cable.from} -> ${cable.to}`);
    const route = next.routes.find((r) => r.cableId === cable.id)!;
    const others = next.routeLegs.filter((l) => !route.legIds.includes(l.id));
    if (mm === null) {
      next = { ...next, routes: next.routes.filter((r) => r !== route), routeLegs: others };
      continue;
    }
    const leg = {
      id: `leg:test:${cable.id}`,
      routeId: route.id,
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

// L2 (circuit-1): board → Living box → Hallway box, a light and a switch off each box.
const L2 = {
  [`device-1 -> ${BOX2}`]: 5000,
  [`${BOX2} -> ${BOX4}`]: 3000,
  [`${BOX2} -> device-2`]: 1000,
  [`${BOX4} -> device-17`]: 2000,
  [`${BOX2} -> device-3`]: 1500,
  [`${BOX4} -> device-18`]: 9000,
};

describe("circuitLength", () => {
  it("is the routed way from the board to the farthest device, switches left out", () => {
    const plan = routedAs(sample, "circuit-1", L2);
    // device-17: 5 + 3 + 2 m. The switch beyond it (17 m) is not a load.
    expect(circuitLength(plan, "circuit-1")).toEqual({
      circuitId: "circuit-1",
      farthestMm: 10000,
      farthestDeviceId: "device-17",
    });
  });

  it("follows a Socket chain from socket to socket", () => {
    const plan = routedAs(sample, "circuit-2", {
      "device-1 -> box:space-2:room-junction:2.5": 4000,
      "box:space-2:room-junction:2.5 -> device-5": 1200,
      "device-5 -> device-4": 2500,
    });
    expect(circuitLength(plan, "circuit-2")).toMatchObject({
      farthestMm: 7700,
      farthestDeviceId: "device-4",
    });
  });

  it("is unknown while a cable on the way to a device has no route", () => {
    const plan = routedAs(sample, "circuit-1", { ...L2, [`${BOX2} -> ${BOX4}`]: null });
    expect(circuitLength(plan, "circuit-1")).toEqual({
      circuitId: "circuit-1",
      farthestMm: null,
      farthestDeviceId: null,
    });
  });

  it("is unknown while a device the Circuit feeds has no cable to it", () => {
    const routed = routedAs(sample, "circuit-1", L2);
    const plan: Plan = {
      ...routed,
      cables: routed.cables.filter((c) => !(c.circuitId === "circuit-1" && c.to === "device-17")),
    };
    expect(circuitLength(plan, "circuit-1")).toMatchObject({ farthestMm: null, farthestDeviceId: null });
  });

  it("is unknown for a Circuit with no cable, and undefined for no Circuit", () => {
    const plan: Plan = { ...sample, cables: sample.cables.filter((c) => c.circuitId !== "circuit-1") };
    expect(circuitLength(plan, "circuit-1")).toMatchObject({ farthestMm: null });
    expect(circuitLength(plan, "circuit-99")).toBeUndefined();
  });

  it("has one entry per Circuit, the same from shuffled cables", () => {
    const plan = routedAs(sample, "circuit-1", L2);
    const all = circuitLengths(plan);
    expect([...all.keys()].sort()).toEqual(plan.circuits.map((c) => c.id).sort());
    const shuffled: Plan = {
      ...plan,
      cables: [...plan.cables].reverse(),
      routes: [...plan.routes].reverse(),
    };
    expect([...circuitLengths(shuffled)].sort()).toEqual([...all].sort());
    // Every sample Circuit is routed.
    expect([...all.values()].every((l) => l.farthestMm !== null && l.farthestMm > 0)).toBe(true);
  });
});
