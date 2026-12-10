import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  boardOrder,
  circuitLoad,
  createMemoryFolder,
  createProject,
  ruleNumber,
  type Plan,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

/*
 * The load model (#268, PRD #256 story 42): assessed load = Continuous loads + Diversity factor × the
 * rest, a Socket's Design load once whatever its gangs, Outlets by gang, and the limit A × 230 V × 0.8.
 */

/** One 4000 x 3000 bedroom (space-2, wall-face-1 its top) on a Level with a kitchen beside it (space-3). */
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
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 2000, y: 1500 }, name: "Bed" });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 7000, y: 1500 }, name: "Kit" });
  plan = applyEdit(plan, {
    type: "setRoomTypeAndName",
    spaceId: "space-2",
    roomType: "bedroom",
    name: "Bed",
  });
  plan = applyEdit(plan, {
    type: "setRoomTypeAndName",
    spaceId: "space-3",
    roomType: "kitchen",
    name: "Kit",
  });
  base = deepFreeze(plan);
});

const socket = (plan: Plan, offsetMm: number, overrides?: Record<string, unknown>) => {
  const next = applyEdit(plan, {
    type: "addDevice",
    deviceType: "socket",
    mount: "wall",
    wallFaceId: "wall-face-1",
    offsetMm,
  });
  if (overrides === undefined) return next;
  const id = next.devices.at(-1)!.id;
  return applyEdit(next, { type: "updateDevice", deviceId: id, changes: { overrides } });
};
const light = (plan: Plan, x: number) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: { x, y: 1500 },
  });

describe("Assessed load", () => {
  it("counts a Socket's Design load once whatever its gangs, and its Outlets by gang", () => {
    let plan = socket(base, 500); // 1 gang
    plan = socket(plan, 1500, { gangs: 2 });
    const [circuit] = boardOrder(plan);
    // 2 × 200 W at the socket factor 0.5; Outlets 1 + 2.
    expect(circuitLoad(plan, circuit!.id)).toMatchObject({
      feeds: "sockets",
      designLoadW: 400,
      continuousW: 0,
      assessedLoadW: 200,
      outlets: 3,
      maxOutlets: 6,
      limitW: 16 * 230 * 0.8,
      overLoad: false,
      overOutlets: false,
    });
  });

  it("adds Continuous loads in full and the rest at the Diversity factor", () => {
    let plan = socket(base, 500, { designLoadW: 1000 });
    plan = socket(plan, 1500, { designLoadW: 600, continuous: true });
    const [circuit] = boardOrder(plan);
    // 600 W in full + 0.5 × 1000 W.
    expect(circuitLoad(plan, circuit!.id)).toMatchObject({ continuousW: 600, assessedLoadW: 1100 });
  });

  it("counts lights by load only, at the lights factor 1", () => {
    let plan = light(base, 1000);
    plan = light(plan, 3000);
    const [circuit] = boardOrder(plan);
    expect(circuitLoad(plan, circuit!.id)).toMatchObject({
      feeds: "lights",
      assessedLoadW: 120,
      outlets: 0,
      maxOutlets: null,
      limitW: 10 * 230 * 0.8,
    });
  });

  it("counts a dedicated appliance at the dedicated factor, over its breaker when it is", () => {
    let plan = applyEdit(base, {
      type: "addDevice",
      deviceType: "oven",
      mount: "wall",
      wallFaceId: "wall-face-5",
      offsetMm: 1000,
    });
    // The proposal sizes it B20 (protection.ts); the user's B16 is too small for 3.5 kW.
    plan = applyEdit(plan, {
      type: "setCircuitBreaker",
      circuitId: boardOrder(plan)[0]!.id,
      curve: "B",
      ratingA: 16,
    });
    const [circuit] = boardOrder(plan);
    expect(circuitLoad(plan, circuit!.id)).toMatchObject({
      feeds: "direct",
      assessedLoadW: 3500,
      maxOutlets: null,
      overLoad: true,
    });
  });

  it("reads the factors, the Outlet limit and the load margin from the project's rule numbers", () => {
    let plan = socket(base, 500);
    plan = applyEdit(plan, { type: "setRuleNumber", key: "diversitySockets", value: 1 });
    plan = applyEdit(plan, { type: "setRuleNumber", key: "outlets-per-circuit.maxOutletsGeneral", value: 4 });
    plan = applyEdit(plan, { type: "setRuleNumber", key: "assessed-load-vs-breaker.loadFactor", value: 0.5 });
    const [circuit] = boardOrder(plan);
    expect(circuitLoad(plan, circuit!.id)).toMatchObject({
      assessedLoadW: 200,
      maxOutlets: 4,
      limitW: 16 * 230 * 0.5,
    });
    expect(ruleNumber(plan, "diversitySockets")).toBe(1);
  });
});

describe("Rule numbers", () => {
  it("keeps overrides apart from the defaults; a Reset or the default value drops the override", () => {
    let plan = applyEdit(base, { type: "setRuleNumber", key: "diversitySockets", value: 0.7 });
    expect(plan.ruleSet.overrides).toEqual({ diversitySockets: 0.7 });
    expect(plan.ruleSet.parameters.diversitySockets).toBe(0.5);
    expect(ruleNumber(plan, "diversitySockets")).toBe(0.7);
    plan = applyEdit(plan, { type: "setRuleNumber", key: "diversitySockets", value: null });
    expect(plan.ruleSet.overrides).toEqual({});
    plan = applyEdit(plan, { type: "setRuleNumber", key: "diversitySockets", value: 0.5 });
    expect(plan.ruleSet.overrides).toEqual({});
  });

  it("refuses an unknown number and a value out of range", () => {
    expect(() => applyEdit(base, { type: "setRuleNumber", key: "nope", value: 1 })).toThrow(
      /unknown rule number/,
    );
    expect(() => applyEdit(base, { type: "setRuleNumber", key: "diversityLights", value: 1.5 })).toThrow();
    expect(() =>
      applyEdit(base, { type: "setRuleNumber", key: "outlets-per-circuit.maxOutletsGeneral", value: 2.5 }),
    ).toThrow();
    expect(() =>
      applyEdit(base, { type: "setRuleNumber", key: "assessed-load-vs-breaker.loadFactor", value: 0 }),
    ).toThrow();
  });

  it("has no kitchen counter limit any more", () => {
    const rule = base.ruleSet.rules.find((r) => r.id === "outlets-per-circuit")!;
    expect(rule.params).toEqual({ maxOutletsGeneral: 6 });
  });
});
