import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bom, compareIds, type DeviceRow, type Plan } from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { SAMPLE_HAND_COUNT } from "./fixtures/m5/sample-hand-count.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The BOM's Boxes and devices section (PRD #256 story 19): boxes by kind, sockets by gang count,
 * switches by kind, light outlets and IP44 rows. Built on the finished sample house (fixtures/m5).
 */

const sample: Plan = deepFreeze(
  parseAnyPlan(JSON.parse(readFileSync(new URL("./fixtures/m5/sample-plan.json", import.meta.url), "utf8")))
    .plan,
);

type Device = Plan["devices"][number];
const rowsOf = (plan: Plan) => bom(plan).devices.devices;
const row = (
  plan: Plan,
  kind: DeviceRow["kind"],
  variant: DeviceRow["variant"],
  gangs = 1,
  ip44 = false,
): DeviceRow | undefined =>
  rowsOf(plan).find((r) => r.kind === kind && r.variant === variant && r.gangs === gangs && r.ip44 === ip44);
const withDevice = (plan: Plan, id: string, changes: Partial<Device>): Plan => ({
  ...plan,
  devices: plan.devices.map((d) => (d.id === id ? ({ ...d, ...changes } as Device) : d)),
});
const ofType = (plan: Plan, type: string) => plan.devices.filter((d) => d.type === type);

describe("BOM: boxes", () => {
  it("counts the sample house's boxes as the hand count does", () => {
    const section = bom(sample).devices;
    const byKind = Object.fromEntries(section.boxes.map((b) => [b.kind, b.count]));
    expect(byKind).toEqual(SAMPLE_HAND_COUNT.totals.boxes);
    expect(section.totalBoxes).toBe(13 + 17 + 7 + 2);
  });

  it("lists box kinds in a fixed order and leaves out a kind with none", () => {
    expect(bom(sample).devices.boxes.map((b) => b.kind)).toEqual([
      "room-junction",
      "device",
      "deep",
      "connection",
    ]);
    const noBoxes: Plan = {
      ...sample,
      devices: sample.devices.filter((d) => d.type === "board"),
      cables: [],
      boxes: [],
    };
    expect(bom(noBoxes).devices.boxes).toEqual([]);
    expect(bom(noBoxes).devices.totalBoxes).toBe(0);
  });

  it("buys one Device box per gang", () => {
    const [socket] = ofType(sample, "socket");
    const plan = withDevice(sample, socket!.id, { gangs: 3 });
    expect(bom(plan).devices.totalBoxes).toBe(bom(sample).devices.totalBoxes + 2);
  });
});

describe("BOM: devices", () => {
  it("counts every wall and ceiling device of the sample house once, the board and hardwired appliances aside", () => {
    const types = new Map(sample.catalog.deviceTypes.map((t) => [t.id, t]));
    const wanted = sample.devices.filter((d) => {
      const type = types.get(d.type)!;
      return (
        type.kind === "socket" ||
        type.kind === "switch" ||
        type.kind === "light" ||
        (type.kind === "appliance" && (d.ending ?? type.ending) === "socket")
      );
    });
    expect(bom(sample).devices.totalDevices).toBe(wanted.length);
    expect(
      rowsOf(sample)
        .flatMap((r) => r.deviceIds)
        .sort(),
    ).toEqual(wanted.map((d) => d.id).sort());
  });

  it("gives sockets by gang count and lights as light outlets", () => {
    expect(row(sample, "socket", "gang", 1)?.count).toBeGreaterThan(0);
    const lights = ofType(sample, "light-ceiling").length;
    expect(row(sample, "light", "outlet")?.count).toBe(lights);
  });

  it("makes a socket a row of its own by gang count", () => {
    const [socket] = ofType(sample, "socket");
    const plan = withDevice(sample, socket!.id, { gangs: 2 });
    expect(row(plan, "socket", "gang", 2)).toMatchObject({ count: 1, deviceIds: [socket!.id] });
    expect(row(plan, "socket", "gang", 1)!.count).toBe(row(sample, "socket", "gang", 1)!.count - 1);
  });

  it("takes a socket-ending appliance for a socket and a hardwired one for none", () => {
    const dishwasher = ofType(sample, "dishwasher");
    expect(dishwasher.length).toBeGreaterThan(0);
    const ids = rowsOf(sample).flatMap((r) => r.deviceIds);
    for (const d of dishwasher) expect(ids).toContain(d.id);
    for (const d of ofType(sample, "cooktop")) expect(ids).not.toContain(d.id);
  });

  it("gives switches by kind: one-way by gangs, two-way", () => {
    const switches = ofType(sample, "switch");
    const twoWay = row(sample, "switch", "two-way");
    expect(twoWay?.count).toBe(2);
    expect(row(sample, "switch", "gang", 1)!.count).toBe(switches.length - 2);
    const [one] = row(sample, "switch", "gang", 1)!.deviceIds;
    const plan = withDevice(sample, one!, { gangs: 2 });
    expect(row(plan, "switch", "gang", 2)).toMatchObject({ count: 1, deviceIds: [one] });
  });

  it("counts the middle switch of a three-switch output as an Intermediate switch", () => {
    const twoWay = row(sample, "switch", "two-way")!.deviceIds;
    const output = sample.switchedOutputs.find((o) => o.switches.some((s) => twoWay.includes(s.deviceId)))!;
    // A third switch on the output, with an id between the two: the middle one in traveler order.
    const [first] = [...twoWay].sort(compareIds);
    const middle = { ...sample.devices.find((d) => d.id === first)!, id: `${first}a` };
    const three: Plan = {
      ...sample,
      devices: [...sample.devices, middle],
      switchedOutputs: sample.switchedOutputs.map((o) =>
        o.id === output.id ? { ...o, switches: [...o.switches, { deviceId: middle.id, gang: 1 }] } : o,
      ),
    };
    expect(row(three, "switch", "intermediate")).toMatchObject({ count: 1, deviceIds: [middle.id] });
    expect(row(three, "switch", "two-way")).toMatchObject({
      count: 2,
      deviceIds: [...twoWay].sort(compareIds),
    });
  });

  it("counts the switches of an Impulse relay output as pushbuttons", () => {
    const twoWay = row(sample, "switch", "two-way")!.deviceIds;
    const output = sample.switchedOutputs.find((o) => o.switches.some((s) => twoWay.includes(s.deviceId)))!;
    const relay: Plan = {
      ...sample,
      switchedOutputs: sample.switchedOutputs.map((o) =>
        o.id === output.id ? { ...o, mode: "impulse-relay" as const } : o,
      ),
    };
    expect(row(relay, "switch", "pushbutton")).toMatchObject({
      count: 2,
      deviceIds: [...twoWay].sort(compareIds),
    });
    expect(row(relay, "switch", "two-way")).toBeUndefined();
  });

  it("gives IP44 devices rows of their own", () => {
    const [socket] = ofType(sample, "socket");
    const plan = withDevice(sample, socket!.id, { ipRating: 44 });
    expect(row(plan, "socket", "gang", 1, true)).toMatchObject({ count: 1, deviceIds: [socket!.id] });
    expect(row(plan, "socket", "gang", 1)!.count).toBe(row(sample, "socket", "gang", 1)!.count - 1);
    // The sample's wall light is IP44 by catalog type.
    const wall = ofType(sample, "light-wall");
    expect(row(sample, "light", "outlet", 1, true)?.count).toBe(wall.length);
  });

  it("is the same twice and from shuffled input", () => {
    const shuffled: Plan = {
      ...sample,
      devices: [...sample.devices].reverse(),
      cables: [...sample.cables].reverse(),
      boxes: [...sample.boxes].reverse(),
      switchedOutputs: [...sample.switchedOutputs].reverse(),
    };
    expect(bom(shuffled).devices).toEqual(bom(sample).devices);
    expect(bom({ ...sample }).devices).toEqual(bom(sample).devices);
  });
});
