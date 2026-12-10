import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  breakerRatings,
  circuitWiring,
  createMemoryFolder,
  createProject,
  derive,
  minCrossSection,
  type Edit,
  type Plan,
  type Warning,
} from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The rule checks and their Suggested fixes (#274, PRD #256 stories 60–63, 69; grilling #232):
 * each check fires and clears, each fix is one edit that Locks only its field, Safety Warnings are
 * red, and a `verify` rule's Warnings are Unverified until the project confirms the rule.
 */

/** A kitchen (space-2), a bedroom (space-3) and a bathroom (space-4), 4000 x 3000 each; the board in the kitchen. */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  const rect = (x0: number) => [
    { a: { x: x0, y: 0 }, b: { x: x0 + 4000, y: 0 } },
    { a: { x: x0 + 4000, y: 0 }, b: { x: x0 + 4000, y: 3000 } },
    { a: { x: x0 + 4000, y: 3000 }, b: { x: x0, y: 3000 } },
    { a: { x: x0, y: 3000 }, b: { x: x0, y: 0 } },
  ];
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0), ...rect(5000), ...rect(10000)],
  });
  for (const [x, name] of [
    [2000, "Kit"],
    [7000, "Bed"],
    [12000, "Bath"],
  ] as const)
    plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x, y: 1500 }, name });
  for (const [spaceId, roomType, name] of [
    ["space-2", "kitchen", "Kit"],
    ["space-3", "bedroom", "Bed"],
    ["space-4", "bathroom", "Bath"],
  ] as const)
    plan = applyEdit(plan, { type: "setRoomTypeAndName", spaceId, roomType, name });
  plan = applyEdit(plan, {
    type: "addDevice",
    deviceType: "board",
    mount: "wall",
    wallFaceId: "wall-face-3",
    offsetMm: 2000,
  });
  base = deepFreeze(plan);
});

const KITCHEN = "wall-face-1";
const BEDROOM = "wall-face-5";
const BATHROOM = "wall-face-9";

const add = (plan: Plan, deviceType: string, face: string, offsetMm: number) =>
  applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId: face, offsetMm });
const light = (plan: Plan, x: number) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: { x, y: 1500 },
  });
const lastDevice = (plan: Plan) => plan.devices.at(-1)!.id;
const circuitOf = (plan: Plan, deviceId: string) =>
  plan.circuits.find((c) => c.deviceIds.includes(deviceId))!;
const circuitById = (plan: Plan, id: string) => plan.circuits.find((c) => c.id === id)!;
const warningsOf = (plan: Plan, ruleId: string): Warning[] =>
  derive(plan).warnings.filter((w) => w.ruleId === ruleId);
const only = (plan: Plan, ruleId: string): Warning => {
  const found = warningsOf(plan, ruleId);
  expect(found, ruleId).toHaveLength(1);
  return found[0]!;
};
/** Apply a Warning's fix by its label, as one edit. */
function fix(plan: Plan, warning: Warning, label: string | RegExp): Plan {
  const found = warning.suggestedFix?.find((f) =>
    typeof label === "string" ? f.label === label : label.test(f.label),
  );
  expect(found, `${warning.ruleId}: ${String(label)}`).toBeDefined();
  return applyEdit(plan, found!.edit as Edit);
}
const labels = (w: Warning) => (w.suggestedFix ?? []).map((f) => f.label);

/** A kitchen light (B10, 1.5 mm²): the plan and its Circuit's id. */
function kitchenLights(): { plan: Plan; circuitId: string } {
  const plan = light(base, 2000);
  return { plan, circuitId: circuitOf(plan, lastDevice(plan)).id };
}

describe("Breaker vs Cross-section (red)", () => {
  it("fires for B16 on 1.5 mm², offers Use B10 and Use 2.5 mm², and clears", () => {
    const { plan: lit, circuitId } = kitchenLights();
    expect(warningsOf(lit, "breaker-vs-cross-section")).toEqual([]);
    const plan = applyEdit(lit, { type: "setCircuitBreaker", circuitId, curve: "B", ratingA: 16 });
    const warning = only(plan, "breaker-vs-cross-section");
    expect(warning).toMatchObject({ severity: "error", objectIds: [circuitId] });
    expect(labels(warning)).toEqual(["Use B10", "Use 2.5 mm²"]);

    const b10 = fix(plan, warning, "Use B10");
    expect(circuitById(b10, circuitId).breaker.ratingA).toBe(10);
    expect(circuitById(b10, circuitId).lockedFields).toEqual(["breaker"]);
    expect(warningsOf(b10, "breaker-vs-cross-section")).toEqual([]);
  });

  it("'Use 2.5 mm²' Locks only the Cross-section; the Circuit's cables take 2.5 mm²", () => {
    const { plan: lit, circuitId } = kitchenLights();
    const plan = applyEdit(lit, { type: "setCircuitBreaker", circuitId, curve: "B", ratingA: 16 });
    const fixed = fix(plan, only(plan, "breaker-vs-cross-section"), "Use 2.5 mm²");
    const circuit = circuitById(fixed, circuitId);
    expect(circuit.crossSectionMm2).toBe(2.5);
    expect(circuit.breaker.ratingA).toBe(16);
    expect(circuit.lockedFields).toEqual(["breaker", "crossSection"]);
    expect(warningsOf(fixed, "breaker-vs-cross-section")).toEqual([]);
    const types = fixed.cables
      .filter((c) => c.circuitId === circuitId)
      .map((c) => fixed.catalog.cableTypes.find((t) => t.id === c.type)!.crossSectionMm2);
    expect(types.length).toBeGreaterThan(0);
    expect(new Set(types)).toEqual(new Set([2.5]));
    // The proposal keeps the Locked Cross-section on the next edit.
    expect(circuitById(light(fixed, 3000), circuitId).crossSectionMm2).toBe(2.5);
  });

  it("needs 4 mm² for B20 and B25, and follows the rule numbers", () => {
    let plan = add(base, "socket", BEDROOM, 1000);
    const circuitId = circuitOf(plan, lastDevice(plan)).id;
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId, curve: "B", ratingA: 20 });
    expect(labels(only(plan, "breaker-vs-cross-section"))).toEqual(["Use B16", "Use 4 mm²"]);
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId, curve: "B", ratingA: 25 });
    expect(labels(only(plan, "breaker-vs-cross-section"))).toEqual(["Use B16", "Use 4 mm²"]);
    plan = applyEdit(plan, {
      type: "setRuleNumber",
      key: "breaker-vs-cross-section.minCrossSectionMm2ForB25",
      value: 2.5,
    });
    expect(warningsOf(plan, "breaker-vs-cross-section")).toEqual([]);
  });

  it("takes its breaker ratings from the rule's table: B10, B16, B20, B25, plus any the plan's rule set adds", () => {
    expect(breakerRatings(base)).toEqual([10, 16, 20, 25]);
    const rule = base.ruleSet.rules.find((r) => r.id === "breaker-vs-cross-section")!;
    const plan: Plan = {
      ...base,
      ruleSet: {
        ...base.ruleSet,
        rules: base.ruleSet.rules.map((r) =>
          r === rule ? { ...r, params: { ...r.params, minCrossSectionMm2ForB32: 6 } } : r,
        ),
      },
    };
    expect(breakerRatings(plan)).toEqual([10, 16, 20, 25, 32]);
    expect(minCrossSection(plan, 32)).toBe(6);
    expect(minCrossSection(base, 32)).toBe(Infinity);
  });
});

/** The sample house (routed) with a Circuit's cables each one straight leg of the length `lengthOf` names. */
function routedAs(plan: Plan, circuitId: string, lengthOf: (c: Plan["cables"][number]) => number) {
  let next = plan;
  for (const cable of plan.cables.filter((c) => c.circuitId === circuitId)) {
    const route = next.routes.find((r) => r.cableId === cable.id)!;
    const others = next.routeLegs.filter((l) => !route.legIds.includes(l.id));
    const leg = {
      id: `leg:test:${cable.id}`,
      routeId: route.id,
      kind: "attic" as const,
      path: [
        { x: 0, y: 0, z: 2950 },
        { x: lengthOf(cable), y: 0, z: 2950 },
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

const house = (name: string) =>
  deepFreeze(
    parseAnyPlan(
      JSON.parse(readFileSync(new URL(`./fixtures/m5/${name}-plan.json`, import.meta.url), "utf8")),
    ).plan,
  );

describe("Voltage drop", () => {
  it("fires over the Circuit's limit, offers the next Cross-section up, and clears", () => {
    // S3 on 2.5 mm², 30 m of route + slack at 0.87 A: 0.20 % + 1 % upstream = 1.20 %; on 4 mm² 1.13 %.
    const sample = house("sample");
    const routed = routedAs(sample, "circuit-2", (c) =>
      c.from === "device-1" ? 20000 : c.to === "device-5" ? 5000 : 3000,
    );
    expect(warningsOf(routed, "voltage-drop")).toEqual([]);
    const plan = applyEdit(routed, {
      type: "setRuleNumber",
      key: "voltage-drop.maxDropPercentOther",
      value: 1.15,
    });
    const s3 = (p: Plan) => warningsOf(p, "voltage-drop").filter((w) => w.objectIds[0] === "circuit-2");
    expect(s3(plan)).toHaveLength(1);
    const warning = s3(plan)[0]!;
    expect(warning).toMatchObject({
      severity: "warning",
      params: { dropPercent: 1.2, limitPercent: 1.15 },
      unverified: true,
    });
    expect(labels(warning)).toEqual(["Use 4 mm²"]);
    const fixed = fix(plan, warning, "Use 4 mm²");
    expect(circuitById(fixed, "circuit-2").crossSectionMm2).toBe(4);
    expect(circuitById(fixed, "circuit-2").lockedFields).toEqual(["crossSection"]);
    expect(s3(fixed)).toEqual([]);
  });
});

/** `n` sockets along the bedroom's top wall, then its right wall. */
function bedroomSockets(plan: Plan, n: number): Plan {
  for (let i = 0; i < n; i++)
    plan = add(plan, "socket", i < 6 ? BEDROOM : "wall-face-6", 300 + (i % 6) * 600);
  return plan;
}

describe("Assessed load and Outlets", () => {
  it("fires for 7 Outlets dragged onto one Circuit; Split circuit splits it again and clears", () => {
    const seven = bedroomSockets(base, 7);
    const ids = seven.devices.filter((d) => d.type === "socket").map((d) => d.id);
    expect(new Set(ids.map((id) => circuitOf(seven, id).id)).size).toBe(2);
    const target = circuitOf(seven, ids[0]!).id;
    const plan = applyEdit(seven, { type: "moveDevices", deviceIds: ids, circuitId: target });
    const warning = only(plan, "outlets-per-circuit");
    expect(warning).toMatchObject({
      severity: "warning",
      objectIds: [target],
      params: { outlets: 7, maxOutlets: 6 },
    });
    expect(labels(warning)).toEqual(["Split circuit"]);
    const split = fix(plan, warning, "Split circuit");
    expect(warningsOf(split, "outlets-per-circuit")).toEqual([]);
    expect(new Set(ids.map((id) => circuitOf(split, id).id)).size).toBe(2);
    expect(split.circuits.every((c) => c.lockedDeviceIds.length === 0)).toBe(true);
  });

  it("fires for ovens dragged onto a socket Circuit; Split circuit puts them back on their own", () => {
    let plan = add(base, "socket", BEDROOM, 300);
    const socket = lastDevice(plan);
    plan = add(plan, "oven", KITCHEN, 500);
    const oven1 = lastDevice(plan);
    plan = add(plan, "oven", KITCHEN, 1500);
    const oven2 = lastDevice(plan);
    const target = circuitOf(plan, socket).id;
    plan = applyEdit(plan, { type: "moveDevices", deviceIds: [oven1, oven2], circuitId: target });
    const warning = only(plan, "assessed-load-vs-breaker");
    expect(warning).toMatchObject({ severity: "warning", objectIds: [target] });
    const split = fix(plan, warning, "Split circuit");
    expect(warningsOf(split, "assessed-load-vs-breaker")).toEqual([]);
    expect(circuitOf(split, oven1).deviceIds).toEqual([oven1]);
    expect(circuitOf(split, oven2).deviceIds).toEqual([oven2]);
  });

  it("fires for a dedicated Circuit whose Locked breaker is too small, with no fix", () => {
    let plan = add(base, "oven", KITCHEN, 500);
    const circuitId = circuitOf(plan, lastDevice(plan)).id;
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId, curve: "B", ratingA: 10 });
    const warning = only(plan, "assessed-load-vs-breaker");
    expect(warning.suggestedFix).toBeUndefined();
  });

  it("offers Split circuit on 'Locked order over its limit', which clears the Locked order", () => {
    let plan = bedroomSockets(base, 5);
    const circuitId = plan.circuits.find((c) => c.deviceIds.length > 0 && c.groupId !== undefined)!.id;
    const second = circuitWiring(plan, circuitId)!.chains[0]!.deviceIds[1]!;
    plan = applyEdit(plan, { type: "splitChain", circuitId, deviceId: second });
    plan = add(plan, "socket", "wall-face-6", 300);
    plan = add(plan, "socket", "wall-face-6", 900);
    expect(circuitById(plan, circuitId).lockedOrder).toBeDefined();
    const warning = only(plan, "locked-order-over-limit");
    expect(warningsOf(plan, "outlets-per-circuit")).toEqual([]);
    const split = fix(plan, warning, "Split circuit");
    expect(circuitById(split, circuitId).lockedOrder).toBeUndefined();
    expect(warningsOf(split, "locked-order-over-limit")).toEqual([]);
    expect(warningsOf(split, "outlets-per-circuit")).toEqual([]);
  });
});

/** Two ovens (dedicated, `loadW` each) on the main Meter: the plan and their Circuit ids. */
function twoOvens(loadW: number): { plan: Plan; a: string; b: string } {
  let plan = add(base, "oven", KITCHEN, 500);
  const a = lastDevice(plan);
  plan = add(plan, "oven", KITCHEN, 1500);
  const b = lastDevice(plan);
  for (const deviceId of [a, b])
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId,
      changes: { overrides: { designLoadW: loadW } },
    });
  return { plan, a: circuitOf(plan, a).id, b: circuitOf(plan, b).id };
}

describe("Phase balance and main fuse, per Meter", () => {
  it("fires when two phases differ by more than 4.6 kVA, not at 4.6", () => {
    const at = (w: number) => {
      const plan = add(base, "oven", KITCHEN, 500);
      return applyEdit(plan, {
        type: "updateDevice",
        deviceId: lastDevice(plan),
        changes: { overrides: { designLoadW: w } },
      });
    };
    expect(warningsOf(at(4600), "phase-imbalance")).toEqual([]);
    const warning = only(at(4700), "phase-imbalance");
    expect(warning).toMatchObject({
      severity: "warning",
      objectIds: ["main"],
      params: { diffKva: 4.7, limitKva: 4.6 },
      unverified: true,
    });
    // One Circuit alone: rebalancing cannot help.
    expect(warning.suggestedFix).toBeUndefined();
  });

  it("offers Rebalance phases only when the unlocked phases can fix it; it moves only those", () => {
    let { plan, a, b } = twoOvens(3000);
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: a, phase: 1 });
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: b, phase: 1 });
    plan = applyEdit(plan, { type: "setRuleNumber", key: "phase-balance.maxImbalanceKva", value: 4 });
    // Both Locked on L1: the Locked phases alone break it, so there is no fix.
    expect(only(plan, "phase-imbalance").suggestedFix).toBeUndefined();
    plan = applyEdit(plan, { type: "unlockCircuitField", circuitId: b, field: "phase" });
    const warning = only(plan, "phase-imbalance");
    expect(labels(warning)).toEqual(["Rebalance phases"]);
    const fixed = fix(plan, warning, "Rebalance phases");
    expect(circuitById(fixed, a)).toMatchObject({ phase: 1, lockedFields: ["phase"] });
    expect(circuitById(fixed, b).phase).not.toBe(1);
    expect(circuitById(fixed, b).lockedFields).toEqual([]);
    expect(warningsOf(fixed, "phase-imbalance")).toEqual([]);
  });

  it("raises the red Main fuse exceeded per Meter, with Rebalance phases when it helps", () => {
    let { plan, a, b } = twoOvens(3000);
    plan = applyEdit(plan, { type: "setMeter", meterId: "main", mainFuseA: 16 });
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: a, phase: 1 });
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: b, phase: 1 });
    const locked = only(plan, "main-fuse-exceeded");
    expect(locked).toMatchObject({
      severity: "error",
      objectIds: ["main"],
      params: { phase: "L1", currentA: 26.1, fuseA: 16 },
    });
    expect(locked.suggestedFix).toBeUndefined();
    expect(locked.unverified).toBeUndefined();
    plan = applyEdit(plan, { type: "unlockCircuitField", circuitId: b, field: "phase" });
    const fixed = fix(plan, only(plan, "main-fuse-exceeded"), "Rebalance phases");
    expect(warningsOf(fixed, "main-fuse-exceeded")).toEqual([]);
  });
});

describe("30 mA RCD (red)", () => {
  it("fires when a bathroom socket's Circuit is set to No RCD; Add to RCD n puts it back under one", () => {
    let plan = light(base, 7000);
    plan = add(plan, "socket", BATHROOM, 1000);
    const circuitId = circuitOf(plan, lastDevice(plan)).id;
    expect(warningsOf(plan, "rcd-30ma")).toEqual([]);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId, to: "none" });
    const warning = only(plan, "rcd-30ma");
    expect(warning).toMatchObject({ severity: "error", objectIds: [circuitId], unverified: true });
    expect(labels(warning)).toEqual([expect.stringMatching(/^Add to RCD \d$/)]);
    const fixed = fix(plan, warning, /^Add to RCD/);
    const circuit = circuitById(fixed, circuitId);
    expect(circuit.rcd).toBe("group");
    expect(fixed.rcdGroups.find((g) => g.id === circuit.rcdGroup)!.name).toBe(
      labels(warning)[0]!.replace("Add to ", ""),
    );
    expect(circuit.lockedFields).toEqual(["rcd"]);
    expect(warningsOf(fixed, "rcd-30ma")).toEqual([]);
  });

  it("covers lights and every bathroom Circuit, not a kitchen oven", () => {
    let plan = light(base, 2000);
    const lights = circuitOf(plan, lastDevice(plan)).id;
    plan = add(plan, "oven", KITCHEN, 500);
    const oven = circuitOf(plan, lastDevice(plan)).id;
    plan = add(plan, "boiler", BATHROOM, 500);
    const boiler = circuitOf(plan, lastDevice(plan)).id;
    for (const circuitId of [lights, oven, boiler])
      plan = applyEdit(plan, { type: "setCircuitRcd", circuitId, to: "none" });
    expect(warningsOf(plan, "rcd-30ma").map((w) => w.objectIds[0])).toEqual([lights, boiler].sort());
  });

  it("offers a new RCD when no group may take it, and Use RCBO second with RCBO per circuit on", () => {
    let plan = light(base, 7000);
    plan = add(plan, "socket", KITCHEN, 1000);
    plan = add(plan, "socket", BATHROOM, 1000);
    const circuitId = circuitOf(plan, lastDevice(plan)).id;
    plan = applyEdit(plan, { type: "setRuleNumber", key: "maxCircuitsPerRcd", value: 1 });
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId, to: "none" });
    const names = plan.rcdGroups.map((g) => g.name);
    const warning = only(plan, "rcd-30ma");
    expect(warning.suggestedFix![0]!.edit).toEqual({ type: "setCircuitRcd", circuitId, to: "new" });
    expect(names).not.toContain(labels(warning)[0]!.replace("Add to ", ""));
    expect(warningsOf(fix(plan, warning, /^Add to/), "rcd-30ma")).toEqual([]);

    const rcbo = applyEdit(plan, { type: "setRcboPerCircuit", on: true });
    const [first, second] = labels(only(rcbo, "rcd-30ma"));
    expect([first?.startsWith("Add to RCD"), second]).toEqual([true, "Use RCBO"]);
    expect(warningsOf(fix(rcbo, only(rcbo, "rcd-30ma"), /^Add to/), "rcd-30ma")).toEqual([]);
    expect(circuitById(fix(rcbo, only(rcbo, "rcd-30ma"), "Use RCBO"), circuitId).rcd).toBe("rcbo");
  });

  it("raises 'Meter without an RCD' for an H-tariff Meter whose only Circuit has No RCD", () => {
    let plan = applyEdit(base, { type: "addMeter", meterId: "h-tariff" });
    plan = add(plan, "ac-unit", BEDROOM, 1000);
    const circuitId = circuitOf(plan, lastDevice(plan)).id;
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId, meterId: "h-tariff" });
    expect(warningsOf(plan, "meter-without-rcd")).toEqual([]);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId, to: "none" });
    expect(warningsOf(plan, "rcd-30ma")).toEqual([]);
    const warning = only(plan, "meter-without-rcd");
    expect(warning).toMatchObject({ severity: "warning", objectIds: ["h-tariff", circuitId] });
    const fixed = fix(plan, warning, /^Add to RCD \d$/);
    expect(circuitById(fixed, circuitId)).toMatchObject({ rcd: "group", meterId: "h-tariff" });
    expect(warningsOf(fixed, "meter-without-rcd")).toEqual([]);
  });
});

/** A bedroom light, a bedroom socket and a kitchen socket, on two RCDs. */
function threeCircuits(): { plan: Plan; bedLight: string; bedSocket: string; kitSocket: string } {
  let plan = light(base, 7000);
  const bedLight = circuitOf(plan, lastDevice(plan)).id;
  plan = add(plan, "socket", BEDROOM, 1000);
  const bedSocket = circuitOf(plan, lastDevice(plan)).id;
  plan = add(plan, "socket", KITCHEN, 1000);
  const kitSocket = circuitOf(plan, lastDevice(plan)).id;
  return { plan, bedLight, bedSocket, kitSocket };
}

const groupOf = (plan: Plan, circuitId: string) => circuitById(plan, circuitId).rcdGroup!;

describe("The three RCD Warnings (amber), each with Re-propose RCD groups", () => {
  it("'Lights and sockets of the same rooms share RCD n'", () => {
    const { plan: three, bedLight, bedSocket } = threeCircuits();
    expect(groupOf(three, bedLight)).not.toBe(groupOf(three, bedSocket));
    const plan = applyEdit(three, {
      type: "setCircuitRcd",
      circuitId: bedSocket,
      to: groupOf(three, bedLight),
    });
    const warning = only(plan, "rcd-lights-sockets-share");
    const group = plan.rcdGroups.find((g) => g.id === groupOf(plan, bedLight))!;
    expect(warning).toMatchObject({
      severity: "warning",
      objectIds: ["main", group.id, ...[bedLight, bedSocket]],
      message: `Lights and sockets of the same rooms share ${group.name}`,
    });
    expect(labels(warning)).toEqual(["Re-propose RCD groups"]);
    const fixed = fix(plan, warning, "Re-propose RCD groups");
    expect(circuitById(fixed, bedSocket).lockedFields).toEqual([]);
    expect(warningsOf(fixed, "rcd-lights-sockets-share")).toEqual([]);
  });

  it("'Only 1 RCD on the main Meter'", () => {
    const { plan: three, bedLight, kitSocket, bedSocket } = threeCircuits();
    let plan = applyEdit(three, {
      type: "setCircuitRcd",
      circuitId: kitSocket,
      to: groupOf(three, bedLight),
    });
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: circuitById(plan, bedSocket).deviceIds });
    const warning = only(plan, "rcd-only-one");
    expect(warning.message).toBe("Only 1 RCD on the main Meter");
    expect(warningsOf(fix(plan, warning, "Re-propose RCD groups"), "rcd-only-one")).toEqual([]);
  });

  it("'RCD n has 7 Circuits (max 6)'", () => {
    let plan = base;
    for (let i = 0; i < 7; i++) plan = add(plan, "oven", i < 6 ? KITCHEN : BEDROOM, 300 + (i % 6) * 600);
    const ovens = plan.circuits.map((c) => c.id);
    const target = groupOf(plan, ovens[0]!);
    for (const circuitId of ovens) plan = applyEdit(plan, { type: "setCircuitRcd", circuitId, to: target });
    const warning = only(plan, "rcd-too-many");
    const name = plan.rcdGroups.find((g) => g.id === target)!.name;
    expect(warning.message).toBe(`${name} has 7 Circuits (max 6)`);
    expect(warningsOf(fix(plan, warning, "Re-propose RCD groups"), "rcd-too-many")).toEqual([]);
  });
});

describe("IP rating by room type (red)", () => {
  it("fires for an IP20 light and socket in a bathroom, not an IP44 wall light; Set IP44 is the device's override", () => {
    let plan = light(base, 12000);
    const bathLight = lastDevice(plan);
    plan = add(plan, "socket", BATHROOM, 500);
    const bathSocket = lastDevice(plan);
    plan = light(plan, 2000);
    plan = add(plan, "light-wall", BATHROOM, 2000);
    const warnings = warningsOf(plan, "ip-rating-by-room-type");
    expect(warnings.map((w) => w.objectIds)).toEqual([[bathLight], [bathSocket]]);
    expect(warnings[0]).toMatchObject({
      severity: "error",
      params: { ip: 20, needed: 44 },
      unverified: true,
    });
    expect(labels(warnings[0]!)).toEqual(["Set IP44"]);
    const fixed = fix(plan, warnings[0]!, "Set IP44");
    expect(fixed.devices.find((d) => d.id === bathLight)!.ipRating).toBe(44);
    expect(warningsOf(fixed, "ip-rating-by-room-type").map((w) => w.objectIds)).toEqual([[bathSocket]]);
  });
});

describe("Unverified rules", () => {
  it("marks a verify rule's Warnings until the project confirms it; Confirm can be taken back", () => {
    const { plan: lit, circuitId } = kitchenLights();
    const plan = applyEdit(lit, { type: "setCircuitBreaker", circuitId, curve: "B", ratingA: 16 });
    expect(only(plan, "breaker-vs-cross-section").unverified).toBe(true);
    const confirmed = applyEdit(plan, {
      type: "confirmRule",
      ruleId: "breaker-vs-cross-section",
      confirmed: true,
    });
    expect(confirmed.ruleSet.confirmed).toEqual(["breaker-vs-cross-section"]);
    expect(only(confirmed, "breaker-vs-cross-section").unverified).toBeUndefined();
    const back = applyEdit(confirmed, {
      type: "confirmRule",
      ruleId: "breaker-vs-cross-section",
      confirmed: false,
    });
    expect(only(back, "breaker-vs-cross-section").unverified).toBe(true);
  });

  it("refuses to confirm a rule that needs no confirming", () => {
    expect(() => applyEdit(base, { type: "confirmRule", ruleId: "main-fuse", confirmed: true })).toThrow(
      /not a rule to confirm/,
    );
  });
});

describe("Severity", () => {
  it("is red only for the Safety Warnings", () => {
    const SAFETY = [
      "breaker-vs-cross-section",
      "rcd-30ma",
      "main-fuse-exceeded",
      "ip-rating-by-room-type",
      "no-catalog-cable",
    ];
    for (const name of ["sample", "fp01", "fp02", "fp03"]) {
      for (const w of derive(house(name)).warnings)
        expect(w.severity === "error", `${name} ${w.ruleId}`).toBe(SAFETY.includes(w.ruleId));
    }
  });
});

describe("Determinism", () => {
  it("gives the same Warnings twice and from shuffled input", () => {
    for (const name of ["sample", "fp01", "fp02", "fp03"]) {
      const plan = house(name);
      const key = (ws: readonly Warning[]) => ws.map((w) => JSON.stringify(w)).sort();
      const once = key(derive(plan).warnings);
      expect(key(derive({ ...plan }).warnings)).toEqual(once);
      const shuffled: Plan = {
        ...plan,
        circuits: [...plan.circuits].reverse(),
        devices: [...plan.devices].reverse(),
        rcdGroups: [...plan.rcdGroups].reverse(),
      };
      expect(key(derive(shuffled).warnings)).toEqual(once);
    }
  });
});
