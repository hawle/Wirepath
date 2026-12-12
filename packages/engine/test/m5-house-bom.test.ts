import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bom, derive, type Bom, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The Milestone 5 acceptance test on the five houses, engine side (#277, PRD #256 "Acceptance
 * test" → "Each house passes when"): the four traced houses' finished plans (fixtures/m5/, the
 * `*-m5.e2e.ts` specs save them after Milestone 4's hand edits) and the user's own house NBY
 * (packages/app/e2e/fixtures/houses/nby.plan.json), each with its saved routes. For each house:
 * - the BOM is identical computed twice and from shuffled input;
 * - its parts (boxes, Wagos, devices, protection, Drill points, pieces per cable type) match the
 *   saved BOM (fixtures/m5/bom/<house>.json) exactly;
 * - its metres per cable type and per Conduit type are within ±5 % of the saved ones (a re-traced
 *   house routes a little differently; the parts must not change);
 * - its Warnings are the exact list below.
 *
 * After a change that should move the numbers, re-save the BOMs with `UPDATE_M5_BOM=1` and check
 * the diff by hand.
 */

const HOUSES = {
  sample: new URL("./fixtures/m5/sample-plan.json", import.meta.url),
  fp01: new URL("./fixtures/m5/fp01-plan.json", import.meta.url),
  fp02: new URL("./fixtures/m5/fp02-plan.json", import.meta.url),
  fp03: new URL("./fixtures/m5/fp03-plan.json", import.meta.url),
  nby: new URL("../../app/e2e/fixtures/houses/nby.plan.json", import.meta.url),
} as const;
type House = keyof typeof HOUSES;

const IP = (device: string, room: string) =>
  `ip-rating-by-room-type: IP rating too low: ${device} in ${room} is IP20, needs IP44`;
/** The default main Meter (3 × 25 A) and the house's cooktop and oven: see each house's e2e list. */
const MAIN_FUSE = "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 25.7 A on 25 A";

/**
 * Each house's Warnings, sorted: the IP Warnings first in the e2e list (Set IP44 fixes them), then
 * what the untouched proposal raises by itself (the reasons are in the `*M5House.ts` lists). The
 * fixtures hold no trigger edit: those are the e2e's.
 */
const WARNINGS: Record<House, readonly string[]> = {
  sample: [
    IP("Ceiling light", "Bathroom"),
    IP("Ceiling light", "Laundry"),
    IP("Main board", "Laundry"),
    IP("Socket", "Bathroom"),
    IP("Socket", "Outdoor"),
    IP("Switch", "Bathroom"),
    IP("Switch", "Laundry"),
    MAIN_FUSE,
  ],
  fp01: [
    IP("Ceiling light", "Bathroom"),
    IP("Ceiling light", "Washroom"),
    IP("Socket", "Bathroom"),
    IP("Socket", "Outdoor"),
    IP("Switch", "Bathroom"),
    IP("Switch", "Washroom"),
  ],
  fp02: [
    IP("Ceiling light", "Bath"),
    IP("Ceiling light", "Ens"),
    IP("Ceiling light", "Garage"),
    IP("Ceiling light", "Ldry"),
    IP("Main board", "Garage"),
    IP("Socket", "Bath"),
    IP("Socket", "Ens"),
    IP("Socket", "Outdoor"),
    IP("Switch", "Bath"),
    IP("Switch", "Ens"),
    IP("Switch", "Garage"),
    IP("Switch", "Garage"),
    IP("Switch", "Ldry"),
    MAIN_FUSE,
  ],
  fp03: [
    "cable-core-overflow: Cable core overflow: the Hub link needs 9 cores, laid as 2 parallel cables",
    IP("Ceiling light", "Bath"),
    IP("Ceiling light", "Ens"),
    IP("Ceiling light", "Garage"),
    IP("Ceiling light", "Laundry"),
    IP("Ceiling light", "Store"),
    IP("Main board", "Garage"),
    IP("Socket", "Bath"),
    IP("Socket", "Ens"),
    IP("Socket", "Outdoor"),
    IP("Switch", "Bath"),
    IP("Switch", "Ens"),
    IP("Switch", "Garage"),
    IP("Switch", "Laundry"),
    IP("Switch", "Store"),
    MAIN_FUSE,
    "voltage-drop: Voltage drop on L2: 3.08 %, over its 3 % limit",
  ],
  nby: [
    IP("Ceiling light", "Bathroom"),
    IP("Ceiling light", "Workshop"),
    IP("Ceiling light", "Workshop"),
    IP("Ceiling light", "Workshop"),
    IP("Socket", "Workshop"),
    IP("Socket", "Workshop"),
    IP("Socket", "Workshop"),
    IP("Socket", "Workshop"),
    IP("Switch", "Bathroom"),
    IP("Switch", "Workshop"),
    IP("Switch", "Workshop"),
    "main-fuse-exceeded: Main fuse exceeded: the main Meter's L1 carries 27.7 A on 25 A",
  ],
};

const load = (house: House): Plan => {
  const { plan, upgraded } = parseAnyPlan(JSON.parse(readFileSync(HOUSES[house], "utf8")));
  expect(upgraded).toBe(false);
  return deepFreeze(plan);
};

/** The Plan with every array the BOM reads in another order. */
const shuffled = (plan: Plan): Plan => ({
  ...plan,
  spaces: [...plan.spaces].reverse(),
  wallFaces: [...plan.wallFaces].reverse(),
  devices: [...plan.devices].reverse(),
  circuits: [...plan.circuits].reverse(),
  switchedOutputs: [...plan.switchedOutputs].reverse(),
  rcdGroups: [...plan.rcdGroups].reverse(),
  boxes: [...plan.boxes].reverse(),
  cables: [...plan.cables].reverse(),
  routes: [...plan.routes].reverse(),
  routeLegs: [...plan.routeLegs].reverse(),
  atticAreas: [...plan.atticAreas].reverse(),
  walls: [...plan.walls].reverse(),
  openings: [...plan.openings].reverse(),
  roomDividers: [...plan.roomDividers].reverse(),
  waypoints: [...plan.waypoints].reverse(),
});

/** What must match the saved BOM exactly: the things counted. */
const partsOf = (b: Bom) => ({
  boxes: b.devices.boxes.map((r) => `${r.kind} × ${r.count}`),
  frames: b.devices.frames.map(
    (r) => `${r.orientation} ${r.positions}-position${r.ip44 ? " IP44" : ""} × ${r.count}`,
  ),
  devices: b.devices.devices.map(
    (r) => `${r.kind} ${r.variant} ${r.gangs}-gang${r.ip44 ? " IP44" : ""} × ${r.count}`,
  ),
  wagos: b.joints.wagos,
  protection: b.protection.meters.map((m) => ({
    meter: m.meterId,
    parts: m.parts.map(
      (p) =>
        `${p.kind}${p.curve ?? ""}${p.ratingA ?? ""}${p.poles === undefined ? "" : ` ${p.poles}P`} × ${p.count}`,
    ),
  })),
  drillPoints: b.drills.rows.map(
    (r) => `${r.kind} Ø${r.drillMm ?? "?"}: ${r.points} points, ${r.holes} holes`,
  ),
  piecesPerCableType: Object.fromEntries(b.cable.types.map((t) => [t.id, t.pieces.length])),
});

/** What must be within ±5 %: the metres, per cable type and per Conduit type. */
const metresOf = (b: Bom) => ({
  cable: Object.fromEntries(b.cable.types.map((t) => [t.id, t.metres])),
  conduit: Object.fromEntries(b.conduit.types.map((t) => [t.typeId, t.metres])),
});

interface SavedBom {
  readonly parts: ReturnType<typeof partsOf>;
  readonly metres: ReturnType<typeof metresOf>;
}

const savedFile = (house: House) => new URL(`./fixtures/m5/bom/${house}.json`, import.meta.url);

const warningsOf = (plan: Plan) =>
  derive(plan)
    .warnings.map((w) => `${w.ruleId}: ${w.message}`)
    .sort();

describe("the Milestone 5 acceptance houses: BOM and Warnings", () => {
  for (const house of Object.keys(HOUSES) as House[]) {
    it(`${house}: the BOM is the same twice and from shuffled input, matches the saved BOM, and the Warnings are exact`, () => {
      const plan = load(house);
      const once = bom(plan);
      expect(once.unrouted).toEqual([]);
      expect(bom(structuredClone(plan))).toEqual(once);
      expect(bom(shuffled(plan))).toEqual(once);

      const now: SavedBom = { parts: partsOf(once), metres: metresOf(once) };
      if (process.env.UPDATE_M5_BOM === "1")
        writeFileSync(savedFile(house), `${JSON.stringify(now, null, 2)}\n`);
      const saved = JSON.parse(readFileSync(savedFile(house), "utf8")) as SavedBom;

      expect(now.parts).toEqual(saved.parts);
      for (const kind of ["cable", "conduit"] as const) {
        expect(Object.keys(now.metres[kind]).sort()).toEqual(Object.keys(saved.metres[kind]).sort());
        for (const [typeId, metres] of Object.entries(saved.metres[kind]))
          expect(Math.abs(now.metres[kind][typeId]! - metres), `${kind} ${typeId}`).toBeLessThanOrEqual(
            metres * 0.05,
          );
      }

      expect(warningsOf(plan)).toEqual([...WARNINGS[house]].sort());
    });

    it(`${house}: every socket and switch insert has its position in a frame`, () => {
      const { frames, devices } = bom(load(house)).devices;
      const inFrames = frames.reduce((n, f) => n + f.positions * f.count, 0);
      const inserts = devices
        .filter((d) => d.kind === "socket" || d.kind === "switch")
        .reduce((n, d) => n + d.gangs * d.count, 0);
      expect(inFrames).toBe(inserts);
    });
  }
});
