import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bom, boxesAndJoints, type Joint } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { SAMPLE_HAND_COUNT, type BoxKind, type CableSize } from "./fixtures/m5/sample-hand-count.ts";

/*
 * The sample house hand count (#263) is a table counted by hand, not by the engine. These checks keep
 * it honest: its totals are the sums of its rows, and it covers every box and cable of the saved plan.
 * #264 compares the engine's Joints Per box view with it row by row.
 */

const { boxes, joints, cables, totals } = SAMPLE_HAND_COUNT;

interface SavedPlan {
  boxes: { id: string }[];
  circuits: { id: string; label: string }[];
  cables: { circuitId: string; kind: string; from: string; to: string }[];
  devices: { id: string; type: string; mount: string }[];
}
const plan: SavedPlan = JSON.parse(
  readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8"),
);

const countBy = <T>(rows: readonly T[], key: (row: T) => string) => {
  const out: Record<string, number> = {};
  for (const row of rows) out[key(row)] = (out[key(row)] ?? 0) + 1;
  return out;
};

describe("the sample house hand count", () => {
  it("gives Wago and jumper totals that are the sums of its Joint rows", () => {
    const wagos = { 2: 0, 3: 0, 5: 0 };
    for (const joint of joints) for (const size of joint.wagos) wagos[size] += 1;
    expect(totals.wagos).toEqual(wagos);
    expect(totals.jumpers).toBe(joints.filter((j) => j.jumper).length);
  });

  it("gives box totals that are the sums of its box rows, one Device box per gang", () => {
    const byKind: Record<BoxKind, number> = { "room-junction": 0, device: 0, deep: 0, connection: 0 };
    for (const box of boxes) byKind[box.kind] += box.count;
    expect(totals.boxes).toEqual(byKind);
  });

  it("gives piece totals per cable type that are the sums of its cable rows", () => {
    expect(totals.pieces).toEqual(countBy(cables, (c) => c.type) as Record<CableSize, number>);
  });

  it("covers every Room junction box and every wall device's box, and no ceiling light", () => {
    const wallDevices = plan.devices
      .filter((d) => d.mount !== "ceiling" && d.type !== "board")
      .map((d) => d.id);
    expect(boxes.map((b) => b.at).sort()).toEqual([...plan.boxes.map((b) => b.id), ...wallDevices].sort());
    const boxIds = new Set(boxes.map((b) => b.at));
    for (const joint of joints) expect(boxIds.has(joint.at), joint.at).toBe(true);
  });

  it("covers every cable of the plan once", () => {
    const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
    const key = (c: { circuit: string; kind: string; from: string; to: string }) =>
      `${c.circuit} ${c.kind} ${c.from} ${c.to}`;
    expect(cables.map(key).sort()).toEqual(
      plan.cables.map((c) => key({ ...c, circuit: label.get(c.circuitId) ?? "?" })).sort(),
    );
  });

  it("gives every row a reason", () => {
    for (const row of [...boxes, ...joints, ...cables]) expect(row.reason.trim()).not.toBe("");
  });
});

/* #264: the engine's Joints Per box view and its derived boxes against the hand count, row by row. */
const loaded = parseAnyPlan(
  JSON.parse(readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8")),
).plan;
const labelOf = new Map(loaded.circuits.map((c) => [c.id, c.label]));
const roleName = (j: Joint) => (j.role === "traveler" ? `Traveler ${j.traveler}` : j.role);
const sortBy = <T>(rows: readonly T[], key: (row: T) => string) =>
  [...rows].sort((a, b) => key(a).localeCompare(key(b)));

describe("the engine against the sample house hand count", () => {
  it("gives the hand count's Joints in the BOM's Per box view, jumpers included", () => {
    const engine = bom(loaded).joints.perBox.flatMap((box) =>
      box.lines.flatMap((line) =>
        line.joints.map((j) => ({
          at: box.deviceId ?? box.boxId,
          circuit: labelOf.get(line.circuitId) ?? "?",
          role: roleName(j),
          conductors: j.conductors,
          wagos: j.wagos,
          jumper: j.jumpers > 0,
        })),
      ),
    );
    const key = (r: { at: string; circuit: string; role: string }) => `${r.at} ${r.circuit} ${r.role}`;
    const byHand = joints.map(({ reason: _, ...row }) => row);
    expect(sortBy(engine, key)).toEqual(sortBy(byHand, key));
  });

  it("gives the hand count's Wago totals: both Wagos of a linked pair, no jumpers", () => {
    expect(bom(loaded).joints.wagos).toEqual(totals.wagos);
  });

  it("gives the hand count's boxes: one per Room junction box and wall device, kind and boxes bought", () => {
    const engine = boxesAndJoints(loaded).boxes.map((b) => ({
      at: b.deviceId ?? b.id,
      kind: b.kind,
      count: b.count,
    }));
    const byHand = boxes.map(({ at, kind, count }) => ({ at, kind, count }));
    expect(sortBy(engine, (r) => r.at)).toEqual(sortBy(byHand, (r) => r.at));
  });
});
