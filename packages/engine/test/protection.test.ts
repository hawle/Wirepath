import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  boardOrder,
  cableCores,
  createMemoryFolder,
  createProject,
  derive,
  meterLoads,
  Plan as PlanSchema,
  serializePlan,
  type Plan,
} from "../src/index.ts";
import { parsePlan } from "../src/serialize.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * Meters, MCBs and phases (#270, PRD #256 stories 50, 53, 54, 56, 57): the MCB proposed per Circuit,
 * the Meters a project has, and phases balanced per Meter, largest assessed load first.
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
  plan = applyEdit(plan, {
    type: "setRoomTypeAndName",
    spaceId: "space-2",
    roomType: "kitchen",
    name: "Kit",
  });
  plan = applyEdit(plan, {
    type: "setRoomTypeAndName",
    spaceId: "space-3",
    roomType: "bedroom",
    name: "Bed",
  });
  plan = applyEdit(plan, {
    type: "addDevice",
    deviceType: "board",
    mount: "wall",
    wallFaceId: "wall-face-3",
    offsetMm: 2000,
  });
  base = deepFreeze(plan);
});

/** Add a wall device on a face of the kitchen (wall-face-1) or the bedroom (wall-face-5). */
function add(
  plan: Plan,
  deviceType: string,
  {
    offsetMm = 500,
    face = "wall-face-1",
    overrides,
  }: { offsetMm?: number; face?: string; overrides?: object } = {},
): Plan {
  let next = applyEdit(plan, { type: "addDevice", deviceType, mount: "wall", wallFaceId: face, offsetMm });
  if (overrides !== undefined)
    next = applyEdit(next, {
      type: "updateDevice",
      deviceId: next.devices.at(-1)!.id,
      changes: { overrides },
    });
  return next;
}

const light = (plan: Plan, x: number) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: { x, y: 1500 },
  });

/** The Circuit of a device. */
const circuitOf = (plan: Plan, deviceId: string) =>
  plan.circuits.find((c) => c.deviceIds.includes(deviceId))!;
const last = (plan: Plan) => circuitOf(plan, plan.devices.at(-1)!.id);

describe("Meters", () => {
  it("starts a project with the main Meter, 3 × 25 A, and every Circuit on it", () => {
    expect(base.meters).toEqual([{ id: "main", phases: 3, mainFuseA: 25 }]);
    const plan = add(base, "socket");
    expect(last(plan).meterId).toBe("main");
  });

  it("refuses a plan without the main Meter first, or with a Meter twice", () => {
    const main = { id: "main", phases: 3, mainFuseA: 25 } as const;
    const night = { id: "night", phases: 1, mainFuseA: 16 } as const;
    const valid = (meters: object[]) => PlanSchema.safeParse({ ...base, meters }).success;
    expect(valid([main, night])).toBe(true);
    expect(valid([night])).toBe(false);
    expect(valid([night, main])).toBe(false);
    expect(valid([main, night, night])).toBe(false);
  });
});

describe("MCB proposal", () => {
  it("gives lights B10 and sockets B16 from their group", () => {
    let plan = add(base, "socket");
    plan = light(plan, 2000);
    const socket = circuitOf(plan, plan.devices.at(-2)!.id);
    const lights = circuitOf(plan, plan.devices.at(-1)!.id);
    expect(socket).toMatchObject({ breaker: { curve: "B", ratingA: 16, poles: 1 }, crossSectionMm2: 2.5 });
    expect(lights).toMatchObject({ breaker: { curve: "B", ratingA: 10, poles: 1 }, crossSectionMm2: 1.5 });
  });

  it("gives a dedicated appliance B16 at least, stepping to B20 and B25 on 4 mm² by its assessed load", () => {
    // 2000 W fits B16 (16 × 230 × 0.8 = 2944 W); 3500 W needs B20 (3680 W); 4500 W B25 (4600 W).
    const cases: [number, number, number, string][] = [
      [2000, 16, 2.5, "nym-j-3x2.5"],
      [3500, 20, 4, "nym-j-3x4"],
      [4500, 25, 4, "nym-j-3x4"],
    ];
    for (const [designLoadW, ratingA, crossSectionMm2, typeId] of cases) {
      const plan = add(base, "oven", { overrides: { designLoadW } });
      const circuit = last(plan);
      expect(circuit, `${designLoadW} W`).toMatchObject({
        breaker: { curve: "B", ratingA, poles: 1 },
        crossSectionMm2,
      });
      const cable = plan.cables.find((c) => c.circuitId === circuit.id)!;
      expect(cableCores(plan).get(cable.id)!.typeId).toBe(typeId);
    }
  });

  it("raises the red 'No catalog cable for this load' above B25, and keeps B25", () => {
    const plan = add(base, "oven", { overrides: { designLoadW: 5000 } });
    const circuit = last(plan);
    expect(circuit.breaker.ratingA).toBe(25);
    const warnings = derive(plan).warnings.filter((w) => w.ruleId === "no-catalog-cable");
    expect(warnings).toEqual([expect.objectContaining({ severity: "error", objectIds: [circuit.id] })]);
    expect(warnings[0]!.message).toMatch(/No catalog cable/);
    // Within B25 the Warning clears.
    const fits = applyEdit(plan, {
      type: "updateDevice",
      deviceId: plan.devices.at(-1)!.id,
      changes: { overrides: { designLoadW: 4500 } },
    });
    expect(derive(fits).warnings.filter((w) => w.ruleId === "no-catalog-cable")).toEqual([]);
  });

  it("compares a 3-phase Circuit's per-phase current, P / 3, with its rating; 3 poles", () => {
    // 12 kW is 4000 W per phase: over B20 (3680 W), within B25 (4600 W).
    const plan = add(base, "cooktop", { overrides: { designLoadW: 12000 } });
    expect(last(plan)).toMatchObject({ breaker: { curve: "B", ratingA: 25, poles: 3 }, crossSectionMm2: 4 });
    expect(last(add(base, "cooktop")).breaker).toEqual({ curve: "B", ratingA: 16, poles: 3 });
  });

  it("takes the curve from the catalog device: C for the AC unit, B for the Boiler", () => {
    expect(last(add(base, "ac-unit")).breaker).toEqual({ curve: "C", ratingA: 16, poles: 1 });
    expect(last(add(base, "boiler")).breaker).toEqual({ curve: "B", ratingA: 16, poles: 1 });
  });
});

describe("The catalog's AC unit and Boiler", () => {
  it("are continuous, dedicated and direct appliances of 2500 W and 2000 W", () => {
    const types = base.catalog.deviceTypes;
    expect(types.find((t) => t.id === "ac-unit")).toMatchObject({
      name: "AC unit",
      kind: "appliance",
      designLoadW: 2500,
      continuous: true,
      dedicated: true,
      direct: true,
      ending: "hardwired",
      breakerCurve: "C",
    });
    expect(types.find((t) => t.id === "boiler")).toMatchObject({
      name: "Boiler",
      designLoadW: 2000,
      continuous: true,
      dedicated: true,
      direct: true,
      breakerCurve: "B",
    });
  });
});

/** Ovens of these loads, each on its own Circuit, added in this order along the kitchen and bedroom walls. */
function appliances(plan: Plan, loadsW: readonly number[]): Plan {
  return loadsW.reduce(
    (p, designLoadW, i) =>
      add(p, "oven", {
        face: i < 3 ? "wall-face-1" : "wall-face-5",
        offsetMm: 600 + (i % 3) * 1200,
        overrides: { designLoadW },
      }),
    plan,
  );
}

/** Each oven's phase, by its load. */
const phasesByLoad = (plan: Plan) =>
  Object.fromEntries(
    plan.devices
      .filter((d) => d.type === "oven")
      .map((d) => [d.designLoadW!, circuitOf(plan, d.id).phase ?? "3P"]),
  );

describe("Phases", () => {
  it("are sticky: each new Circuit goes onto the least-loaded phase of its Meter", () => {
    const plan = appliances(base, [1000, 1500, 2000, 2500, 3000]);
    // 1000 → L1, 1500 → L2, 2000 → L3, 2500 → L1 (1000 W), 3000 → L2 (1500 W).
    expect(phasesByLoad(plan)).toEqual({ 1000: 1, 1500: 2, 2000: 3, 2500: 1, 3000: 2 });
    expect(meterLoads(plan).get("main")).toMatchObject({
      phases: 3,
      mainFuseA: 25,
      phaseLoadW: [3500, 4500, 2000],
    });
  });

  it("go largest assessed load first onto the least-loaded phase when Re-optimize rebalances them", () => {
    const plan = applyEdit(appliances(base, [1000, 1500, 2000, 2500, 3000]), { type: "resplitCircuits" });
    // 3000 → L1, 2500 → L2, 2000 → L3, 1500 → L3 (2000 W), 1000 → L2 (2500 W).
    expect(phasesByLoad(plan)).toEqual({ 3000: 1, 2500: 2, 2000: 3, 1500: 3, 1000: 2 });
    expect(meterLoads(plan).get("main")!.phaseLoadW).toEqual([3000, 3500, 3500]);
  });

  it("place Locked phases first, and Re-optimize keeps them", () => {
    let plan = appliances(base, [1000, 1500, 2000, 2500, 3000]);
    const id = (w: number) => circuitOf(plan, plan.devices.find((d) => d.designLoadW === w)!.id).id;
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: id(3000), phase: 1 });
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: id(1000), phase: 1 });
    plan = applyEdit(plan, { type: "resplitCircuits" });
    // L1 holds 4000 W of Locked phases; then 2500 → L2, 2000 → L3, 1500 → L3 (2000 < 2500).
    expect(phasesByLoad(plan)).toEqual({ 3000: 1, 1000: 1, 2500: 2, 2000: 3, 1500: 3 });
  });

  it("put a 3-phase Circuit on all three, P / 3 each, before the others", () => {
    let plan = add(base, "cooktop", { overrides: { designLoadW: 6000 } });
    expect(last(plan).phase).toBeUndefined();
    plan = appliances(plan, [1000, 500]);
    expect(phasesByLoad(plan)).toEqual({ 1000: 1, 500: 2 });
    expect(meterLoads(plan).get("main")!.phaseLoadW).toEqual([3000, 2500, 2000]);
  });

  it("are all L1 on a 1-phase Meter", () => {
    let plan = applyEdit(base, { type: "setMeter", meterId: "main", phases: 1 });
    plan = appliances(plan, [1000, 1500]);
    expect(phasesByLoad(plan)).toEqual({ 1000: 1, 1500: 1 });
    expect(meterLoads(plan).get("main")!.phaseLoadW).toEqual([2500]);
    expect(meterLoads(plan).get("main")!.phaseCurrentA[0]).toBeCloseTo(2500 / 230);
  });

  it("are the same twice and from shuffled input", () => {
    const plan = appliances(base, [1000, 1500, 2000, 2500, 3000]);
    const once = applyEdit(plan, { type: "resplitCircuits" });
    const twice = applyEdit(plan, { type: "resplitCircuits" });
    expect(twice.circuits).toEqual(once.circuits);
    const shuffled: Plan = {
      ...plan,
      circuits: [...plan.circuits].reverse(),
      devices: [...plan.devices].reverse(),
    };
    const fromShuffled = applyEdit(shuffled, { type: "resplitCircuits" });
    const view = (p: Plan) =>
      [...p.circuits]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((c) => [c.id, c.meterId, c.breaker, c.crossSectionMm2, c.phase]);
    expect(view(fromShuffled)).toEqual(view(once));
    expect(meterLoads(fromShuffled).get("main")).toEqual(meterLoads(once).get("main"));
  });
});

describe("Meters in Project settings → Supply", () => {
  it("adds Night, H-tariff and Other (1 × 16 A), in that order, at most once each; the main Meter stays", () => {
    let plan = applyEdit(base, { type: "addMeter", meterId: "other" });
    plan = applyEdit(plan, { type: "addMeter", meterId: "night" });
    expect(plan.meters.map((m) => m.id)).toEqual(["main", "night", "other"]);
    expect(plan.meters[1]).toEqual({ id: "night", phases: 1, mainFuseA: 16 });
    expect(() => applyEdit(plan, { type: "addMeter", meterId: "night" })).toThrow(/already/);
    expect(() => applyEdit(plan, { type: "removeMeter", meterId: "main" })).toThrow(/main Meter/);
    plan = applyEdit(plan, { type: "setMeter", meterId: "night", phases: 3, mainFuseA: 20 });
    expect(plan.meters[1]).toEqual({ id: "night", phases: 3, mainFuseA: 20 });
    expect(() => applyEdit(plan, { type: "setMeter", meterId: "night", mainFuseA: 0 })).toThrow();
  });

  it("saves and opens a project with all four Meters, in their order (not sorted by id)", () => {
    let plan = base;
    for (const meterId of ["night", "h-tariff", "other"] as const)
      plan = applyEdit(plan, { type: "addMeter", meterId });
    const reopened = parsePlan(serializePlan(plan));
    expect(reopened.meters.map((m) => m.id)).toEqual(["main", "night", "h-tariff", "other"]);
  });

  it("moves a Circuit onto a Meter by hand, Locking only its Meter; its phase follows the Meter", () => {
    let plan = appliances(base, [1000, 1500]);
    plan = applyEdit(plan, { type: "addMeter", meterId: "night" });
    const circuit = last(plan);
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId: circuit.id, meterId: "night" });
    const moved = plan.circuits.find((c) => c.id === circuit.id)!;
    expect(moved).toMatchObject({ meterId: "night", phase: 1, lockedFields: ["meter"] });
    expect(meterLoads(plan).get("night")).toMatchObject({ circuitIds: [circuit.id], phaseLoadW: [1500] });
    expect(() =>
      applyEdit(plan, { type: "setCircuitMeter", circuitId: circuit.id, meterId: "other" }),
    ).toThrow();
  });

  it("puts a removed Meter's Circuits back on the main Meter", () => {
    let plan = appliances(base, [1000]);
    plan = applyEdit(plan, { type: "addMeter", meterId: "h-tariff" });
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId: last(plan).id, meterId: "h-tariff" });
    plan = applyEdit(plan, { type: "removeMeter", meterId: "h-tariff" });
    expect(plan.meters.map((m) => m.id)).toEqual(["main"]);
    expect(last(plan)).toMatchObject({ meterId: "main", lockedFields: [] });
    expect(last(plan).phase).toBeDefined();
  });

  it("drops the phase locks of a Meter that goes 1-phase, every Circuit on L1", () => {
    let plan = appliances(base, [1000, 1500]);
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: last(plan).id, phase: 3 });
    plan = applyEdit(plan, { type: "setMeter", meterId: "main", phases: 1 });
    expect(last(plan)).toMatchObject({ phase: 1, lockedFields: [] });
  });

  it("keeps a Locked L1 when the Meter's phases change: L1 is there on 1 and on 3 phases", () => {
    let plan = applyEdit(appliances(base, [1000, 1500]), { type: "setMeter", meterId: "main", phases: 1 });
    plan = applyEdit(plan, { type: "lockCircuitField", circuitId: last(plan).id, field: "phase" });
    expect(last(plan)).toMatchObject({ phase: 1, lockedFields: ["phase"] });
    plan = applyEdit(plan, { type: "setMeter", meterId: "main", phases: 3 });
    expect(last(plan)).toMatchObject({ phase: 1, lockedFields: ["phase"] });
    plan = applyEdit(plan, { type: "setMeter", meterId: "main", phases: 1 });
    expect(last(plan)).toMatchObject({ phase: 1, lockedFields: ["phase"] });
  });
});

describe("Editing protection", () => {
  it("sets the breaker's curve and rating, Locking only the breaker; the proposal keeps it", () => {
    let plan = add(base, "socket");
    const id = last(plan).id;
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId: id, curve: "C", ratingA: 20 });
    expect(last(plan)).toMatchObject({
      breaker: { curve: "C", ratingA: 20, poles: 1 },
      lockedFields: ["breaker"],
    });
    // A rule-breaking choice (B20 on the group's 2.5 mm²) is kept, and survives another edit.
    plan = add(plan, "socket", { offsetMm: 2500 });
    expect(circuitOf(plan, plan.devices.at(-1)!.id)).toMatchObject({
      id,
      breaker: { curve: "C", ratingA: 20 },
    });
    expect(() =>
      applyEdit(plan, { type: "setCircuitBreaker", circuitId: id, curve: "B", ratingA: 0 }),
    ).toThrow();
  });

  it("gives a dedicated Circuit the Cross-section its Locked rating needs", () => {
    let plan = add(base, "dishwasher");
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId: last(plan).id, curve: "B", ratingA: 25 });
    expect(last(plan)).toMatchObject({ breaker: { ratingA: 25 }, crossSectionMm2: 4 });
  });

  it("sets a phase, Locking only the phase; refuses one on a 3-phase Circuit or a 1-phase Meter", () => {
    let plan = appliances(base, [1000]);
    const id = last(plan).id;
    plan = applyEdit(plan, { type: "setCircuitPhase", circuitId: id, phase: 2 });
    expect(last(plan)).toMatchObject({ phase: 2, lockedFields: ["phase"] });
    const cooktop = add(base, "cooktop");
    expect(() =>
      applyEdit(cooktop, { type: "setCircuitPhase", circuitId: last(cooktop).id, phase: 2 }),
    ).toThrow(/3-phase/);
    const onePhase = applyEdit(plan, { type: "setMeter", meterId: "main", phases: 1 });
    expect(() => applyEdit(onePhase, { type: "setCircuitPhase", circuitId: id, phase: 2 })).toThrow(
      /1-phase/,
    );
  });

  it("locks a field as it is, and unlocks one field or all of them", () => {
    let plan = appliances(base, [1000, 1500]);
    const id = last(plan).id;
    plan = applyEdit(plan, { type: "lockCircuitField", circuitId: id, field: "phase" });
    plan = applyEdit(plan, { type: "lockCircuitField", circuitId: id, field: "breaker" });
    expect(last(plan).lockedFields).toEqual(["breaker", "phase"]);
    const before = last(plan).phase;
    plan = applyEdit(plan, { type: "resplitCircuits" });
    expect(last(plan).phase).toBe(before);
    plan = applyEdit(plan, { type: "unlockCircuitField", circuitId: id, field: "phase" });
    expect(last(plan).lockedFields).toEqual(["breaker"]);
    plan = applyEdit(plan, { type: "unlockCircuitField", circuitId: id });
    expect(last(plan).lockedFields).toEqual([]);
  });

  it("leaves the Plan as it is when the Circuit is already Locked on that Meter", () => {
    let plan = appliances(base, [1000]);
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId: last(plan).id, meterId: "main" });
    expect(last(plan).lockedFields).toEqual(["meter"]);
    expect(applyEdit(plan, { type: "setCircuitMeter", circuitId: last(plan).id, meterId: "main" })).toBe(
      plan,
    );
  });

  it("drops a proposed Circuit with a Locked field when its last device goes (story 44)", () => {
    let plan = add(base, "dishwasher");
    const id = last(plan).id;
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId: id, curve: "B", ratingA: 20 });
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: [plan.devices.at(-1)!.id] });
    expect(plan.circuits.find((c) => c.id === id)).toBeUndefined();
  });

  it("goes back to the proposal when a field is unlocked", () => {
    let plan = add(base, "socket");
    const id = last(plan).id;
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId: id, curve: "B", ratingA: 10 });
    plan = applyEdit(plan, { type: "unlockCircuitField", circuitId: id, field: "breaker" });
    expect(last(plan).breaker).toEqual({ curve: "B", ratingA: 16, poles: 1 });
  });

  it("clears every field lock on Back to suggestions; the Meter goes back to main", () => {
    let plan = appliances(base, [1000, 1500]);
    plan = applyEdit(plan, { type: "addMeter", meterId: "night" });
    const id = last(plan).id;
    plan = applyEdit(plan, { type: "setCircuitMeter", circuitId: id, meterId: "night" });
    plan = applyEdit(plan, { type: "setCircuitBreaker", circuitId: id, curve: "C", ratingA: 16 });
    plan = applyEdit(plan, { type: "clearCircuitLocks" });
    expect(last(plan)).toMatchObject({
      meterId: "main",
      breaker: { curve: "B", ratingA: 16 },
      lockedFields: [],
    });
  });
});

void boardOrder;
