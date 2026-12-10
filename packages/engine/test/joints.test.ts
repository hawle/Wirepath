import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bom, boxesAndJoints, cableId, wagosFor, type Joint, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Joints and derived boxes (PRD #256 stories 11–13, 20): one Joint per Circuit per role in each box,
 * sized to its Wago, and the box behind each wall device from story 13's table. Built on the
 * finished sample house (fixtures/m5), with a few devices and cables added where a rule needs it.
 */

const sample: Plan = deepFreeze(
  parseAnyPlan(JSON.parse(readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8")))
    .plan,
);

const LIVING_15 = "box:space-2:room-junction:1.5";
const LIVING_25 = "box:space-2:room-junction:2.5";
const LAUNDRY_15 = "box:space-3:room-junction:1.5";
const KITCHEN_15 = "box:space-8:room-junction:1.5";
const L2 = "circuit-1";
const S3 = "circuit-2";
const L1 = "circuit-3";
const L4 = "circuit-11";

const at = (plan: Plan, location: string) =>
  boxesAndJoints(plan).joints.filter((j) => j.location === location);
const view = (joints: readonly Joint[]) =>
  joints.map(
    (j) =>
      `${j.circuitId} ${j.role}${j.traveler === undefined ? "" : ` ${j.traveler}`} ${j.conductors} [${j.wagos.join("+")}]`,
  );
const boxOf = (plan: Plan, deviceId: string) =>
  boxesAndJoints(plan).boxes.find((b) => b.deviceId === deviceId);

type Device = Plan["devices"][number];
type Cable = Plan["cables"][number];

/** The plan with copies of a device (new ids) and cables between the given ends, each routed 1 m. */
function withAdded(
  plan: Plan,
  copies: readonly { of: string; id: string }[],
  cables: readonly Omit<Cable, "id" | "locked">[],
  edit: (p: Plan) => Plan = (p) => p,
): Plan {
  const devices: Device[] = copies.map(({ of, id }) => ({ ...plan.devices.find((d) => d.id === of)!, id }));
  const added = cables.map((c) => ({ ...c, id: cableId(c), locked: false }));
  const routes = added.map((c) => ({
    id: `route:test:${c.id}`,
    cableId: c.id,
    legIds: [`leg:test:${c.id}`],
    waypointIds: [],
  }));
  const legs = routes.map((r) => ({
    id: r.legIds[0]!,
    routeId: r.id,
    kind: "wall-zone" as const,
    path: [
      { x: 0, y: 0, z: 2400 },
      { x: 1000, y: 0, z: 2400 },
    ],
  }));
  return edit({
    ...plan,
    devices: [...plan.devices, ...devices],
    cables: [...plan.cables, ...added],
    routes: [...plan.routes, ...routes],
    routeLegs: [...plan.routeLegs, ...legs],
  });
}

describe("Joints in a Room junction box", () => {
  it("one per Circuit per role, counting every conductor of that role that ends in the box", () => {
    // Living box (1.5 mm²): L2's Feeder, Hub link, switch cable and light hop; L4's Feeder, switch cable, light hop.
    expect(view(at(sample, LIVING_15))).toEqual([
      "circuit-1 N 4 [5]",
      "circuit-1 PE 4 [5]",
      "circuit-1 L 3 [3]",
      "circuit-1 Ls 2 [2]",
      "circuit-11 N 3 [3]",
      "circuit-11 PE 3 [3]",
      "circuit-11 L 2 [2]",
      "circuit-11 Ls 2 [2]",
    ]);
  });

  it("never shares PE between Circuits", () => {
    const pe = at(sample, LIVING_15).filter((j) => j.role === "PE");
    expect(pe.map((j) => j.circuitId)).toEqual([L2, L4]);
    for (const j of pe) expect(j.conductorIds.every((id) => id.includes(j.circuitId))).toBe(true);
  });

  it("joins Traveler 1 of one switch with Traveler 1 of the other in a Wago-2", () => {
    for (const box of [LAUNDRY_15, KITCHEN_15]) {
      const travelers = at(sample, box).filter((j) => j.role === "traveler");
      expect(view(travelers)).toEqual(["circuit-3 traveler 1 2 [2]", "circuit-3 traveler 2 2 [2]"]);
      expect(travelers.every((j) => j.outputId === "switched-output-9")).toBe(true);
    }
  });

  it("past 5 conductors links two Wagos with a jumper, which takes a slot in each: 7 → Wago-5 + Wago-5", () => {
    // Five more Socket chains out of the Living box (2.5 mm²): S3's Feeder + 6 chain hops = 7 per role.
    const extra = [90, 91, 92, 93, 94].map((n) => ({ of: "device-4", id: `device-${n}` }));
    const plan = withAdded(
      sample,
      extra,
      extra.map(({ id }) => ({
        type: "nym-j-3x2.5",
        circuitId: S3,
        kind: "chain-hop",
        from: LIVING_25,
        to: id,
      })),
    );
    const s3 = at(plan, LIVING_25).filter((j) => j.circuitId === S3);
    expect(view(s3)).toEqual(["circuit-2 N 7 [5+5]", "circuit-2 PE 7 [5+5]", "circuit-2 L 7 [5+5]"]);
    expect(s3.every((j) => j.jumpers === 1)).toBe(true);

    // Per box shows the jumper; the totals count both Wagos and no jumpers.
    const section = bom(plan).joints;
    const line = section.perBox.find((b) => b.boxId === LIVING_25)!.lines.find((l) => l.circuitId === S3)!;
    expect(line.joints.map((j) => [j.wagos, j.jumpers])).toEqual([
      [[5, 5], 1],
      [[5, 5], 1],
      [[5, 5], 1],
    ]);
    const before = bom(sample).joints.wagos;
    // S3's three Wago-2 became three Wago-5 + Wago-5 pairs; the new sockets end on their terminals.
    expect(section.wagos).toEqual({ 2: before[2] - 3, 3: before[3], 5: before[5] + 6 });
    expect(Object.keys(section.wagos)).toEqual(["2", "3", "5"]);
  });

  it("caps a conductor alone in a box with a Wago-2", () => {
    // An L1 Hub link on from the Kitchen box to the Living box (1.5 mm²) with nothing there for it.
    const plan = withAdded(
      sample,
      [],
      [{ type: "nym-j-3x1.5", circuitId: L1, kind: "hub-link", from: KITCHEN_15, to: LIVING_15 }],
    );
    expect(view(at(plan, LIVING_15).filter((j) => j.circuitId === L1))).toEqual([
      "circuit-3 N 1 [2]",
      "circuit-3 PE 1 [2]",
      "circuit-3 L 1 [2]",
    ]);
  });
});

describe("Wago sizes", () => {
  it("2 → Wago-2, 3 → Wago-3, 4–5 → Wago-5; past 5 Wagos linked by jumpers, a jumper taking a slot at each end", () => {
    expect([1, 2, 3, 4, 5].map(wagosFor)).toEqual([[2], [2], [3], [5], [5]]);
    // 4 + jumper | jumper + 2.
    expect(wagosFor(6)).toEqual([5, 3]);
    // 4 + jumper | jumper + 3.
    expect(wagosFor(7)).toEqual([5, 5]);
    expect(wagosFor(8)).toEqual([5, 5]);
    // 4 + jumper | jumper + 3 + jumper | jumper + 2.
    expect(wagosFor(9)).toEqual([5, 5, 3]);
    expect(wagosFor(11)).toEqual([5, 5, 5]);
  });
});

describe("the box behind each device (story 13's table)", () => {
  it("socket, last in chain: a Device box, the cable on its terminals", () => {
    expect(boxOf(sample, "device-4")).toMatchObject({ id: "box:device-4:device", kind: "device", count: 1 });
    const joints = at(sample, "box:device-4:device");
    expect(view(joints)).toEqual(["circuit-2 N 1 []", "circuit-2 PE 1 []", "circuit-2 L 1 []"]);
  });

  it("socket, mid-chain: a Deep box with 3 × Wago-3 (in, out, lead)", () => {
    expect(boxOf(sample, "device-5")?.kind).toBe("deep");
    const joints = at(sample, "box:device-5:deep");
    expect(view(joints)).toEqual(["circuit-2 N 3 [3]", "circuit-2 PE 3 [3]", "circuit-2 L 3 [3]"]);
    expect(joints.every((j) => j.lead && j.conductorIds.length === 2)).toBe(true);
  });

  it("switch: a Device box on its terminals, its unused N capped with a Wago-2", () => {
    expect(boxOf(sample, "device-3")?.kind).toBe("device");
    expect(view(at(sample, "box:device-3:device"))).toEqual([
      "circuit-1 N 1 [2]",
      "circuit-1 PE 1 []",
      "circuit-1 L 1 []",
      "circuit-1 Ls 1 []",
    ]);
  });

  it("ceiling light: no box, a chain looped through the fitting's terminals", () => {
    expect(boxOf(sample, "device-2")).toBeUndefined();
    // A second ceiling light after the Living light: still no box and no Wago.
    const plan = withAdded(
      sample,
      [{ of: "device-2", id: "device-90" }],
      [{ type: "nym-j-3x1.5", circuitId: L2, kind: "chain-hop", from: "device-2", to: "device-90" }],
    );
    expect(boxOf(plan, "device-2")).toBeUndefined();
    const joints = at(plan, "device-2");
    expect(joints.length).toBeGreaterThan(0);
    expect(joints.every((j) => j.wagos.length === 0)).toBe(true);
  });

  it("wall light: a Device box, a Deep box mid-chain, its chain looped through its terminals", () => {
    expect(boxOf(sample, "device-32")?.kind).toBe("device");
    // A second wall light after the Outdoor wall light, on the same switch.
    const plan = withAdded(
      sample,
      [{ of: "device-32", id: "device-90" }],
      [{ type: "nym-j-3x1.5", circuitId: L4, kind: "chain-hop", from: "device-32", to: "device-90" }],
      (p) => ({
        ...p,
        switchedOutputs: p.switchedOutputs.map((o) =>
          o.lightIds.includes("device-32") ? { ...o, lightIds: [...o.lightIds, "device-90"] } : o,
        ),
      }),
    );
    expect(boxOf(plan, "device-32")?.kind).toBe("deep");
    // Joints along a Light chain are at the device's terminals: no Wagos, no lead.
    expect(view(at(plan, "box:device-32:deep"))).toEqual([
      "circuit-11 N 2 []",
      "circuit-11 PE 2 []",
      "circuit-11 Ls 2 []",
    ]);
    expect(boxOf(plan, "device-90")?.kind).toBe("device");
  });

  it("a parallel overflow cable does not make a device mid-chain", () => {
    const sw = sample.cables.find((c) => c.kind === "switch-cable" && c.to === "device-3")!;
    const { id: _, ...ends } = sw;
    const plan = {
      ...sample,
      cables: [...sample.cables, { ...ends, id: cableId({ ...ends, parallel: 2 }) }],
    };
    expect(boxOf(plan, "device-3")?.kind).toBe("device");
  });

  it("appliance with a socket ending: as a socket; hardwired: a Connection box", () => {
    expect(boxOf(sample, "device-10")?.kind).toBe("device");
    expect(boxOf(sample, "device-8")).toMatchObject({
      id: "box:device-8:connection",
      kind: "connection",
      count: 1,
    });
    expect(at(sample, "box:device-8:connection").every((j) => j.wagos.length === 0)).toBe(true);
  });

  it("buys one Device box per gang", () => {
    const plan = {
      ...sample,
      devices: sample.devices.map((d) => (d.id === "device-3" ? { ...d, gangs: 2 } : d)),
    };
    expect(boxOf(plan, "device-3")).toMatchObject({ kind: "device", count: 2 });
  });

  it("derives no box for the board, and keeps the saved Room junction boxes", () => {
    const { boxes } = boxesAndJoints(sample);
    expect(boxes.some((b) => b.deviceId === "device-1")).toBe(false);
    expect(boxes.filter((b) => b.kind === "room-junction").map((b) => b.id)).toEqual(
      sample.boxes.map((b) => b.id).sort(),
    );
    expect(boxesAndJoints(sample).joints.some((j) => j.location === "device-1")).toBe(false);
  });
});

describe("the BOM's Joints section", () => {
  it("Per box: boxes from the board outwards, one line per Circuit in board order", () => {
    const { perBox } = bom(sample).joints;
    // L1 is the first Circuit in board order: its Feeder reaches the Laundry box first.
    expect(perBox[0]!.boxId).toBe(LAUNDRY_15);
    const living = perBox.find((b) => b.boxId === LIVING_15)!;
    expect(living.lines.map((l) => l.circuitId)).toEqual([L2, L4]);
    // Only Wago Joints: a last socket's terminals are not listed.
    expect(perBox.some((b) => b.deviceId === "device-4")).toBe(false);
    expect(perBox.find((b) => b.deviceId === "device-5")).toMatchObject({ kind: "deep" });
  });

  it("Per Circuit: Circuits in board order, each with its boxes", () => {
    const { perCircuit } = bom(sample).joints;
    expect(perCircuit[0]!.circuitId).toBe(L1);
    const l1 = perCircuit[0]!.boxes.map((b) => b.boxId);
    expect(l1.slice(0, 2)).toEqual([LAUNDRY_15, KITCHEN_15]);
  });

  it("is the same computed twice and from shuffled input", () => {
    const once = bom(sample).joints;
    const shuffled: Plan = {
      ...sample,
      cables: [...sample.cables].reverse(),
      circuits: [...sample.circuits].reverse(),
      devices: [...sample.devices].reverse(),
      boxes: [...sample.boxes].reverse(),
      switchedOutputs: [...sample.switchedOutputs].reverse(),
      catalog: { ...sample.catalog, cableTypes: [...sample.catalog.cableTypes].reverse() },
    };
    expect(bom({ ...sample }).joints).toEqual(once);
    expect(bom(shuffled).joints).toEqual(once);
    expect(boxesAndJoints(shuffled)).toEqual(boxesAndJoints(sample));
  });
});
