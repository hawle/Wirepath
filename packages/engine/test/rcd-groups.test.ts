import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  bom,
  boardProtection,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  leastFullRcdGroup,
  rcdClash,
  type Plan,
} from "../src/index.ts";
import { parseAnyPlan } from "../src/migrate.ts";
import { withTopology } from "../src/topology.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * RCD groups, RCBOs and the head end per Meter (#271, PRD #256 stories 51–53, 55, 56; grilling #231):
 * every final Circuit under a 30 mA type A RCD, at least 2 RCDs on the main Meter and at most 6
 * Circuits each, lights never with the same rooms' sockets, sticky like phases.
 */

/** A 4000 x 3000 kitchen (space-2, wall-face-1 its top) and a bedroom beside it (space-3, wall-face-5). */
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
  plan = applyEdit(plan, { type: "addWallFaces", levelId: "level-1", faces: [...rect(0), ...rect(5000)] });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 2000, y: 1500 }, name: "Kit" });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 7000, y: 1500 }, name: "Bed" });
  for (const [spaceId, roomType, name] of [
    ["space-2", "kitchen", "Kit"],
    ["space-3", "bedroom", "Bed"],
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

/** Add a wall device on a face; returns the Plan and the new device's id. */
function add(plan: Plan, deviceType: string, face: string, offsetMm: number): Plan {
  return applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId: face, offsetMm });
}

const light = (plan: Plan, x: number) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: { x, y: 1500 },
  });

/** `count` ovens, each on its own Circuit, along the kitchen wall then the bedroom wall. */
function ovens(plan: Plan, count: number): Plan {
  for (let i = 0; i < count; i++) plan = add(plan, "oven", i < 7 ? KITCHEN : BEDROOM, 300 + (i % 7) * 500);
  return plan;
}

const circuitOf = (plan: Plan, deviceId: string) =>
  plan.circuits.find((c) => c.deviceIds.includes(deviceId))!;
const last = (plan: Plan) => circuitOf(plan, plan.devices.at(-1)!.id);
const groupOf = (plan: Plan, circuitId: string) =>
  plan.rcdGroups.find((g) => g.id === plan.circuits.find((c) => c.id === circuitId)!.rcdGroup);

/** A bedroom light, a bedroom socket, a kitchen light and a kitchen socket: L(bed), S(bed), L(kit), S(kit). */
function fourCircuits(plan: Plan): {
  plan: Plan;
  bedLight: string;
  bedSocket: string;
  kitLight: string;
  kitSocket: string;
} {
  plan = light(plan, 7000);
  const bedLight = last(plan).id;
  plan = add(plan, "socket", BEDROOM, 1000);
  const bedSocket = last(plan).id;
  plan = light(plan, 2000);
  const kitLight = last(plan).id;
  plan = add(plan, "socket", KITCHEN, 1000);
  const kitSocket = last(plan).id;
  return { plan, bedLight, bedSocket, kitLight, kitSocket };
}

/** Every rule of story 51 that a proposal (no Locks) keeps. */
function expectRcdRules(plan: Plan) {
  for (const board of boardProtection(plan)) {
    const onGroups = board.rcds.flatMap((r) => r.circuitIds);
    expect(board.rcbo, board.meter.id).toEqual([]);
    expect(board.noRcd, board.meter.id).toEqual([]);
    expect([...onGroups].sort(), board.meter.id).toEqual([...board.circuitIds].sort());
    if (board.meter.id === "main" && board.circuitIds.length >= 2)
      expect(board.rcds.length).toBeGreaterThanOrEqual(2);
    if (board.meter.id !== "main" && board.circuitIds.length >= 1)
      expect(board.rcds.length).toBeGreaterThanOrEqual(1);
    for (const rcd of board.rcds) {
      expect(rcd.circuitIds.length, rcd.group.name).toBeLessThanOrEqual(6);
      const circuits = rcd.circuitIds.map((id) => plan.circuits.find((c) => c.id === id)!);
      for (const a of circuits)
        for (const b of circuits)
          expect(rcdClash(plan, a, b), `${a.label} + ${b.label} on ${rcd.group.name}`).toBe(false);
    }
  }
}

describe("The RCD proposal", () => {
  it("puts every Circuit of the sample and the Milestone 5 houses under an RCD, by every rule", async () => {
    const sample = (await createProjectFromSample(createMemoryFolder())).plan;
    const houses = ["sample", "fp01", "fp02", "fp03"].map((h) =>
      withTopology(parseAnyPlan(JSON.parse(readFileSync(`test/fixtures/m5/${h}-plan.json`, "utf8"))).plan),
    );
    for (const plan of [sample, ...houses]) {
      expectRcdRules(plan);
      expectRcdRules(applyEdit(plan, { type: "resplitCircuits" }));
    }
  });

  it("gives the main Meter two RCDs from two Circuits; a light Circuit and its room's sockets never share one", () => {
    let plan = light(base, 7000);
    expect(plan.rcdGroups).toHaveLength(1);
    const lights = last(plan).id;
    plan = add(plan, "socket", BEDROOM, 1000);
    expect(plan.rcdGroups.map((g) => g.name)).toEqual(["RCD 1", "RCD 2"]);
    expect(groupOf(plan, lights)!.name).toBe("RCD 1");
    expect(groupOf(plan, last(plan).id)!.name).toBe("RCD 2");
    expect(rcdClash(plan, circuitOf(plan, plan.devices.at(-2)!.id), last(plan))).toBe(true);
  });

  it("lets kitchen sockets and appliances fill by count: they clash with nothing", () => {
    let { plan, kitLight, kitSocket, bedSocket } = fourCircuits(base);
    plan = add(plan, "oven", KITCHEN, 3000);
    const c = (id: string) => plan.circuits.find((x) => x.id === id)!;
    expect(rcdClash(plan, c(kitLight), c(kitSocket))).toBe(false);
    expect(rcdClash(plan, c(kitLight), last(plan))).toBe(false);
    expect(rcdClash(plan, c(kitLight), c(bedSocket))).toBe(false);
    expectRcdRules(plan);
  });

  it("keeps the lights together and gives the rest the least-full RCD", () => {
    const { plan, bedLight, bedSocket, kitLight, kitSocket } = fourCircuits(base);
    const fresh = applyEdit(plan, { type: "resplitCircuits" });
    const name = (id: string) => groupOf(fresh, id)!.name;
    // Lights first-fit into RCD 1; the bedroom sockets clash there, so RCD 2; the kitchen sockets
    // fill by count: RCD 2 has fewer.
    expect([name(bedLight), name(kitLight), name(bedSocket), name(kitSocket)]).toEqual([
      "RCD 1",
      "RCD 1",
      "RCD 2",
      "RCD 2",
    ]);
  });

  it("opens another RCD past 6 Circuits", () => {
    const plan = applyEdit(ovens(base, 13), { type: "resplitCircuits" });
    const [board] = boardProtection(plan);
    expect(board!.rcds.map((r) => r.circuitIds.length)).toEqual([5, 4, 4]);
    expectRcdRules(plan);
  });

  it("names them RCD 1… and rates them 40 A, or the Rules' rating; 4P on 3-phase, 2P on 1-phase", () => {
    let plan = ovens(base, 2);
    expect(plan.rcdGroups).toEqual([
      { id: "rcd-1", name: "RCD 1", meterId: "main", ratingA: 40, locked: false },
      { id: "rcd-2", name: "RCD 2", meterId: "main", ratingA: 40, locked: false },
    ]);
    expect(boardProtection(plan)[0]!.rcds.map((r) => r.poles)).toEqual([4, 4]);
    plan = applyEdit(plan, { type: "setRuleNumber", key: "rcdRatingA", value: 63 });
    expect(plan.rcdGroups.map((g) => g.ratingA)).toEqual([63, 63]);
    plan = applyEdit(plan, { type: "setMeter", meterId: "main", phases: 1 });
    expect(boardProtection(plan)[0]!.rcds.map((r) => r.poles)).toEqual([2, 2]);
  });

  it("is sticky: Circuits keep their RCD on a change, and a new Circuit joins the RCD that fits", () => {
    let plan = applyEdit(ovens(base, 5), { type: "resplitCircuits" });
    const before = new Map(plan.circuits.map((c) => [c.id, c.rcdGroup]));
    plan = add(plan, "oven", BEDROOM, 2000);
    for (const [id, group] of before) expect(plan.circuits.find((c) => c.id === id)!.rcdGroup).toBe(group);
    // 3 + 2 before: the new one joins the least-full, RCD 2.
    expect(groupOf(plan, last(plan).id)!.name).toBe("RCD 2");
    // Deleting a device leaves the others where they are.
    const kept = applyEdit(plan, { type: "deleteDevices", deviceIds: [plan.devices.at(-3)!.id] });
    for (const c of kept.circuits)
      expect(c.rcdGroup).toBe(plan.circuits.find((x) => x.id === c.id)!.rcdGroup);
  });

  it("gives each extra Meter its own RCD, even with one Circuit, 2P on a 1-phase Meter", () => {
    let plan = ovens(base, 3);
    plan = applyEdit(plan, { type: "addMeter", meterId: "night" });
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId: last(plan).id, meterId: "night" });
    const night = boardProtection(plan).find((b) => b.meter.id === "night")!;
    expect(night.rcds).toHaveLength(1);
    expect(night.rcds[0]).toMatchObject({ poles: 2, circuitIds: [last(plan).id] });
    expect(groupOf(plan, last(plan).id)!.meterId).toBe("night");
    expectRcdRules(plan);
    // Back on the main Meter (Meter removed), it joins an RCD there and the night RCD goes.
    plan = applyEdit(plan, { type: "removeMeter", meterId: "night" });
    expect(plan.rcdGroups.every((g) => g.meterId === "main")).toBe(true);
    expectRcdRules(plan);
  });

  it("re-proposes the unlocked RCD groups on Re-optimize, as from scratch", () => {
    let plan = ovens(base, 4);
    // Build an odd grouping by hand, then let go of it.
    for (const c of plan.circuits)
      plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: c.id, to: "rcd-1" });
    plan = applyEdit(plan, { type: "clearCircuitLocks" });
    expect(boardProtection(plan)[0]!.rcds.map((r) => r.circuitIds.length)).toEqual([4, 0]);
    plan = applyEdit(plan, { type: "resplitCircuits" });
    expect(boardProtection(plan)[0]!.rcds.map((r) => r.circuitIds.length)).toEqual([2, 2]);
  });
});

describe("RCBO per circuit", () => {
  it("gives every Circuit an RCBO and the RCD groups go; off, the groups come back", () => {
    let plan = fourCircuits(base).plan;
    plan = applyEdit(plan, { type: "setRcboPerCircuit", on: true });
    expect(plan.ruleSet.rcboPerCircuit).toBe(true);
    expect(plan.circuits.map((c) => c.rcd)).toEqual(["rcbo", "rcbo", "rcbo", "rcbo"]);
    expect(plan.circuits.every((c) => c.rcdGroup === undefined)).toBe(true);
    expect(plan.rcdGroups).toEqual([]);
    expect(boardProtection(plan)[0]!.rcbo).toHaveLength(4);
    plan = applyEdit(plan, { type: "setRcboPerCircuit", on: false });
    expect(plan.circuits.map((c) => c.rcd)).toEqual(["group", "group", "group", "group"]);
    expectRcdRules(plan);
  });

  it("keeps a Circuit's Locked choice: No RCD stays through both", () => {
    let { plan, kitSocket } = fourCircuits(base);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "none" });
    plan = applyEdit(plan, { type: "setRcboPerCircuit", on: true });
    expect(plan.circuits.find((c) => c.id === kitSocket)!.rcd).toBe("none");
    plan = applyEdit(plan, { type: "setRcboPerCircuit", on: false });
    expect(plan.circuits.find((c) => c.id === kitSocket)!.rcd).toBe("none");
  });
});

describe("Editing a Circuit's 30 mA", () => {
  it("switches one Circuit to an RCBO or No RCD, Locking only its 30 mA", () => {
    const { plan, bedSocket } = fourCircuits(base);
    const rcbo = applyEdit(plan, { type: "setCircuitRcd", circuitId: bedSocket, to: "rcbo" });
    const circuit = rcbo.circuits.find((c) => c.id === bedSocket)!;
    expect(circuit).toMatchObject({ rcd: "rcbo", lockedFields: ["rcd"] });
    expect(circuit.rcdGroup).toBeUndefined();
    expect(boardProtection(rcbo)[0]!.rcbo).toEqual([bedSocket]);
    const none = applyEdit(rcbo, { type: "setCircuitRcd", circuitId: bedSocket, to: "none" });
    expect(boardProtection(none)[0]!.noRcd).toEqual([bedSocket]);
    // Unlocked, it goes back under an RCD.
    const back = applyEdit(none, { type: "unlockCircuitField", circuitId: bedSocket, field: "rcd" });
    expect(back.circuits.find((c) => c.id === bedSocket)).toMatchObject({ rcd: "group", lockedFields: [] });
  });

  it("moves a Circuit to another RCD, Locking it there even when that breaks a rule", () => {
    const { plan, bedLight, bedSocket } = fourCircuits(base);
    const lightsRcd = groupOf(plan, bedLight)!.id;
    const moved = applyEdit(plan, { type: "setCircuitRcd", circuitId: bedSocket, to: lightsRcd });
    expect(moved.circuits.find((c) => c.id === bedSocket)).toMatchObject({
      rcdGroup: lightsRcd,
      lockedFields: ["rcd"],
    });
    // Kept through Re-optimize: the user has the last word (#274 Warns).
    const again = applyEdit(moved, { type: "resplitCircuits" });
    expect(again.circuits.find((c) => c.id === bedSocket)!.rcdGroup).toBe(lightsRcd);
  });

  it("moves a Circuit onto an RCD of another Meter, Locking its Meter and its RCD", () => {
    let plan = ovens(base, 3);
    plan = applyEdit(plan, { type: "addMeter", meterId: "night" });
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId: last(plan).id, meterId: "night" });
    const nightRcd = groupOf(plan, last(plan).id)!.id;
    const first = plan.circuits[0]!.id;
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: first, to: nightRcd });
    expect(plan.circuits.find((c) => c.id === first)).toMatchObject({
      meterId: "night",
      phase: 1,
      rcdGroup: nightRcd,
      lockedFields: ["meter", "rcd"],
    });
  });

  it("puts a Circuit on a new RCD of its Meter", () => {
    const { plan, kitSocket } = fourCircuits(base);
    const next = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "new" });
    expect(next.rcdGroups.map((g) => g.name)).toEqual(["RCD 1", "RCD 2", "RCD 3"]);
    expect(groupOf(next, kitSocket)!.name).toBe("RCD 3");
    expect(() => applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "rcd-9" })).toThrow(
      /rcd-9/,
    );
  });

  it("never hands out an RCD group's id twice, though its name RCD n comes back", () => {
    let { plan, kitSocket } = fourCircuits(base);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "new" });
    expect(groupOf(plan, kitSocket)).toMatchObject({ id: "rcd-3", name: "RCD 3" });
    // Back to suggestions: RCD 3 goes empty and is dropped.
    plan = applyEdit(plan, { type: "unlockCircuitField", circuitId: kitSocket, field: "rcd" });
    plan = applyEdit(plan, { type: "reproposeRcdGroups" });
    expect(plan.rcdGroups.map((g) => g.name)).toEqual(["RCD 1", "RCD 2"]);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "new" });
    expect(groupOf(plan, kitSocket)).toMatchObject({ id: "rcd-4", name: "RCD 3" });
  });

  it("leaves the Plan as it was when Re-optimize finds the same grouping", () => {
    const plan = applyEdit(ovens(base, 4), { type: "resplitCircuits" });
    expect(applyEdit(plan, { type: "resplitCircuits" })).toBe(plan);
  });

  it("drops the RCD lock when the Circuit moves to another Meter, so it gets an RCD there", () => {
    let { plan, kitSocket } = fourCircuits(base);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "new" });
    plan = applyEdit(plan, { type: "addMeter", meterId: "h-tariff" });
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId: kitSocket, meterId: "h-tariff" });
    expect(plan.circuits.find((c) => c.id === kitSocket)!.lockedFields).toEqual(["meter"]);
    expect(groupOf(plan, kitSocket)!.meterId).toBe("h-tariff");
  });

  it("sets an RCD's rating, Locking the group; Re-optimize keeps it, Back to suggestions unlocks it", () => {
    let plan = ovens(base, 4);
    plan = applyEdit(plan, { type: "setRcdGroupRating", groupId: "rcd-2", ratingA: 63 });
    expect(plan.rcdGroups[1]).toMatchObject({ ratingA: 63, locked: true });
    plan = applyEdit(plan, { type: "resplitCircuits" });
    expect(plan.rcdGroups[1]).toMatchObject({ id: "rcd-2", ratingA: 63, locked: true });
    expect(() => applyEdit(plan, { type: "setRcdGroupRating", groupId: "rcd-2", ratingA: 0 })).toThrow();
    plan = applyEdit(plan, { type: "clearCircuitLocks" });
    expect(plan.rcdGroups.map((g) => g.locked)).toEqual([false, false]);
  });

  it("re-proposes the RCD groups on 'Re-propose RCD groups', unlocking them; a Locked No RCD stays", () => {
    let { plan, bedLight, bedSocket, kitSocket } = fourCircuits(base);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: bedSocket, to: groupOf(plan, bedLight)!.id });
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "none" });
    plan = applyEdit(plan, { type: "setRcdGroupRating", groupId: "rcd-1", ratingA: 25 });
    plan = applyEdit(plan, { type: "reproposeRcdGroups" });
    expect(groupOf(plan, bedSocket)!.id).not.toBe(groupOf(plan, bedLight)!.id);
    expect(plan.circuits.find((c) => c.id === bedSocket)!.lockedFields).toEqual([]);
    expect(plan.circuits.find((c) => c.id === kitSocket)).toMatchObject({
      rcd: "none",
      lockedFields: ["rcd"],
    });
    expect(plan.rcdGroups.every((g) => !g.locked && g.ratingA === 40)).toBe(true);
  });
});

describe("leastFullRcdGroup", () => {
  it("finds the least-full RCD of the Circuit's Meter it may join, else none", () => {
    let { plan, bedLight, bedSocket, kitSocket } = fourCircuits(base);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "none" });
    // RCD 1 holds the lights (2), RCD 2 the bedroom sockets (1): the kitchen sockets may join either.
    expect(leastFullRcdGroup(plan, kitSocket)!.name).toBe("RCD 2");
    // The bedroom sockets may not join the lights' RCD, though it is less full.
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: kitSocket, to: "rcd-2" });
    plan = add(plan, "oven", KITCHEN, 3000);
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: last(plan).id, to: "rcd-2" });
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: bedSocket, to: "none" });
    expect(boardProtection(plan)[0]!.rcds.map((r) => r.circuitIds.length)).toEqual([2, 2]);
    expect(groupOf(plan, bedLight)!.name).toBe("RCD 1");
    expect(leastFullRcdGroup(plan, bedSocket)!.name).toBe("RCD 2");
    // With 2 at most per RCD, none may take it ("Add to a new RCD").
    const full = applyEdit(plan, { type: "setRuleNumber", key: "maxCircuitsPerRcd", value: 2 });
    expect(leastFullRcdGroup(full, bedSocket)).toBeUndefined();
  });
});

describe("The board per Meter", () => {
  it("has a main switch (2P / 4P 40 A) and an SPD (T1+T2, 1+1 / 3+1) per Meter", () => {
    let plan = applyEdit(base, { type: "addMeter", meterId: "night" });
    const [main, night] = boardProtection(plan);
    expect(main).toMatchObject({
      mainSwitch: { ratingA: 40, poles: 4 },
      spd: { type: "T1+T2", poles: "3+1" },
    });
    expect(night).toMatchObject({
      mainSwitch: { ratingA: 40, poles: 2 },
      spd: { type: "T1+T2", poles: "1+1" },
    });
  });
});

describe("The BOM's Protection section", () => {
  it("counts each Meter's board parts straight from the suggestion, by rating and poles", () => {
    let { plan, bedSocket, kitSocket } = fourCircuits(base);
    plan = add(plan, "cooktop", KITCHEN, 3000);
    plan = applyEdit(plan, {
      type: "addSwitch",
      lightId: plan.devices.find((d) => d.type === "light-ceiling")!.id,
    });
    plan = applyEdit(plan, { type: "setCircuitRcd", circuitId: bedSocket, to: "rcbo" });
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId: kitSocket, curve: "C", ratingA: 16 });
    plan = applyEdit(plan, { type: "setRcdGroupRating", groupId: "rcd-2", ratingA: 63 });
    plan = applyEdit(plan, { type: "addMeter", meterId: "night" });
    const output = plan.switchedOutputs[0]!;
    plan = applyEdit(plan, { type: "setSwitchedOutputMode", outputId: output.id, mode: "impulse-relay" });
    const rows = (meter: number) =>
      bom(plan).protection.meters[meter]!.parts.map(({ circuitIds: _ids, ...p }) => p);
    expect(bom(plan).protection.meters.map((m) => m.meterId)).toEqual(["main", "night"]);
    expect(rows(0)).toEqual([
      { kind: "main-switch", ratingA: 40, poles: 4, count: 1 },
      { kind: "spd", poles: "3+1", count: 1 },
      { kind: "rcd", ratingA: 40, poles: 4, count: 1 },
      { kind: "rcd", ratingA: 63, poles: 4, count: 1 },
      { kind: "mcb", curve: "B", ratingA: 10, poles: 1, count: 2 },
      { kind: "mcb", curve: "B", ratingA: 16, poles: 3, count: 1 },
      { kind: "mcb", curve: "C", ratingA: 16, poles: 1, count: 1 },
      { kind: "rcbo", curve: "B", ratingA: 16, poles: 2, count: 1 },
      { kind: "impulse-relay", count: 1 },
    ]);
    // An extra Meter with no Circuit still has its head end.
    expect(rows(1)).toEqual([
      { kind: "main-switch", ratingA: 40, poles: 2, count: 1 },
      { kind: "spd", poles: "1+1", count: 1 },
    ]);
    expect(bom(plan).protection.totalParts).toBe(12);
  });
});

describe("Determinism", () => {
  it("is the same twice and from shuffled input", () => {
    const { plan } = fourCircuits(ovens(base, 9));
    const once = applyEdit(plan, { type: "resplitCircuits" });
    const twice = applyEdit(plan, { type: "resplitCircuits" });
    expect(twice.rcdGroups).toEqual(once.rcdGroups);
    expect(twice.circuits).toEqual(once.circuits);
    const shuffled: Plan = {
      ...plan,
      circuits: [...plan.circuits].reverse(),
      devices: [...plan.devices].reverse(),
      rcdGroups: [...plan.rcdGroups].reverse(),
    };
    const fromShuffled = applyEdit(shuffled, { type: "resplitCircuits" });
    const view = (p: Plan) =>
      [...p.circuits].sort((a, b) => a.id.localeCompare(b.id)).map((c) => [c.id, c.rcd, c.rcdGroup]);
    expect(view(fromShuffled)).toEqual(view(once));
    expect(fromShuffled.rcdGroups).toEqual(once.rcdGroups);
    expect(boardProtection(fromShuffled)).toEqual(boardProtection(once));
  });
});
