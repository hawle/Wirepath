import { beforeAll, describe, expect, it } from "vitest";
import {
  addSwitchSpot,
  applyEdit,
  cableCores,
  createMemoryFolder,
  createProject,
  derive,
  switchLinks,
  toggleSwitchLink,
  type Plan,
  type RoomType,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

type Pt = { x: number; y: number };

/**
 * A frozen plan with one Level (level-1, ceiling 2700; its Outdoor area is space-1) and two rooms
 * of type "other" side by side, inside a 300 mm exterior Wall:
 * - space-2 "A", x 0..3000, y 0..3000. Faces: wall-face-1 top (0,0)→(3000,0), wall-face-2 right
 *   (3000,0)→(3000,3000), wall-face-3 bottom, wall-face-4 left.
 * - space-3 "B", x 3200..7200, y 0..3000, behind a 200 mm partition. Faces: wall-face-5 top,
 *   wall-face-6 right, wall-face-7 bottom, wall-face-8 left (3200,3000)→(3200,0), the partner of
 *   wall-face-2.
 * - The exterior faces: wall-face-9 top (-300,-300)→(7500,-300), 10 right, 11 bottom, 12 left.
 */
let base: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  const rect = (x0: number, x1: number, y0: number, y1: number) => [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
    { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
    { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  let plan = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...rect(0, 3000, 0, 3000), ...rect(3200, 7200, 0, 3000), ...rect(-300, 7500, -300, 3300)],
  });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 1500, y: 1500 }, name: "A" });
  plan = applyEdit(plan, { type: "addRoom", levelId: "level-1", point: { x: 5200, y: 1500 }, name: "B" });
  base = deepFreeze(plan);
});

const A = "space-2";
const B = "space-3";

const ceiling = (plan: Plan, position: Pt) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position,
  });
const switchOn = (plan: Plan, wallFaceId: string, offsetMm: number, gangs?: number) => {
  const next = applyEdit(plan, {
    type: "addDevice",
    deviceType: "switch",
    mount: "wall",
    wallFaceId,
    offsetMm,
  });
  if (gangs === undefined) return next;
  const id = next.devices.at(-1)!.id;
  return applyEdit(next, { type: "updateDevice", deviceId: id, changes: { overrides: { gangs } } });
};
const door = (plan: Plan, wallFaceId: string, centreMm: number) =>
  applyEdit(plan, { type: "addOpening", wallFaceId, openingType: "door-90", offsetMm: centreMm - 450 });
const setType = (plan: Plan, spaceId: string, roomType: RoomType) =>
  applyEdit(plan, { type: "setRoomTypeAndName", spaceId, roomType, name: roomType });

/** Each Switched output as `switch:gang+switch:gang -> lights`, locked ones marked. */
const outputsOf = (plan: Plan) =>
  plan.switchedOutputs.map(
    (o) =>
      `${o.switches.map((s) => `${s.deviceId}:${s.gang}`).join("+")} -> ${o.lightIds.join(" ")}${o.locked ? " (locked)" : ""}`,
  );
const warningsOf = (plan: Plan, ruleId: string) =>
  derive(plan)
    .warnings.filter((w) => w.ruleId === ruleId)
    .map((w) => `${w.objectIds.join(" ")}${w.params?.gang === undefined ? "" : ` gang ${w.params.gang}`}`);
const circuitOf = (plan: Plan, deviceId: string) =>
  plan.circuits.find((c) => c.deviceIds.includes(deviceId))?.id;

describe("Switch link proposal", () => {
  it("links gang 1 of a switch to every light in its room, on the lights' Circuit", () => {
    let plan = ceiling(base, { x: 1000, y: 1500 }); // device-1
    plan = ceiling(plan, { x: 2000, y: 1500 }); // device-2
    plan = ceiling(plan, { x: 5000, y: 1500 }); // device-3, in B
    plan = switchOn(plan, "wall-face-3", 500); // device-4, in A
    expect(outputsOf(plan)).toEqual(["device-4:1 -> device-1 device-2"]);
    expect(plan.switchedOutputs[0]).toMatchObject({
      mode: "travelers",
      circuitId: circuitOf(plan, "device-1"),
    });
    expect(circuitOf(plan, "device-4")).toBe(circuitOf(plan, "device-1"));
  });

  it("puts two switches in one room on one output: two-way", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 }); // device-1
    plan = switchOn(plan, "wall-face-3", 500); // device-2
    plan = switchOn(plan, "wall-face-4", 500); // device-3
    expect(outputsOf(plan)).toEqual(["device-2:1+device-3:1 -> device-1"]);
  });

  it("keeps the output's id while lights come and go", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 });
    plan = switchOn(plan, "wall-face-3", 500);
    const id = plan.switchedOutputs[0]!.id;
    plan = ceiling(plan, { x: 1000, y: 1000 });
    expect(plan.switchedOutputs.map((o) => o.id)).toEqual([id]);
  });

  it("leaves gangs 2 and up unlinked, each with a Warning", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 }); // device-1
    plan = switchOn(plan, "wall-face-3", 500, 3); // device-2, 3 gangs
    expect(outputsOf(plan)).toEqual(["device-2:1 -> device-1"]);
    expect(warningsOf(plan, "switch-gang-unlinked")).toEqual(["device-2 gang 2", "device-2 gang 3"]);
  });

  it("warns about a light no switch controls, and clears once a switch is in its room", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 }); // device-1, A
    plan = ceiling(plan, { x: 5000, y: 1500 }); // device-2, B
    expect(warningsOf(plan, "light-not-switched")).toEqual(["device-1", "device-2"]);
    plan = switchOn(plan, "wall-face-6", 500); // device-3, B
    expect(warningsOf(plan, "light-not-switched")).toEqual(["device-1"]);
  });

  it("warns about gang 1 of a switch in a room with no light", () => {
    const plan = switchOn(base, "wall-face-3", 500);
    expect(plan.switchedOutputs).toEqual([]);
    expect(warningsOf(plan, "switch-gang-unlinked")).toEqual(["device-1 gang 1"]);
  });

  it("drops the output with its last switch", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 });
    plan = switchOn(plan, "wall-face-3", 500);
    plan = applyEdit(plan, { type: "deleteDevices", deviceIds: ["device-2"] });
    expect(plan.switchedOutputs).toEqual([]);
    expect(warningsOf(plan, "light-not-switched")).toEqual(["device-1"]);
  });
});

describe("Editing switch links", () => {
  it("pins a gang to the lights ticked, in any room, and keeps the pin", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 }); // device-1, A
    plan = ceiling(plan, { x: 5000, y: 1500 }); // device-2, B
    plan = switchOn(plan, "wall-face-3", 500); // device-3, A
    plan = applyEdit(plan, {
      type: "setSwitchLink",
      deviceId: "device-3",
      gang: 1,
      lightIds: ["device-1", "device-2"],
    });
    expect(outputsOf(plan)).toEqual(["device-3:1 -> device-1 device-2 (locked)"]);
    plan = ceiling(plan, { x: 1000, y: 1000 }); // device-4, A: not added to the locked link
    expect(outputsOf(plan)).toEqual(["device-3:1 -> device-1 device-2 (locked)"]);
    expect(warningsOf(plan, "light-not-switched")).toEqual(["device-4"]);
  });

  it("joins a locked output with the same lights: two-way across rooms", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 }); // device-1, A
    plan = switchOn(plan, "wall-face-3", 500); // device-2, A
    plan = switchOn(plan, "wall-face-6", 500); // device-3, B
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-2", gang: 1, lightIds: ["device-1"] });
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-3", gang: 1, lightIds: ["device-1"] });
    expect(outputsOf(plan)).toEqual(["device-2:1+device-3:1 -> device-1 (locked)"]);
    expect(warningsOf(plan, "switch-gang-unlinked")).toEqual([]);
  });

  it("joins the proposed output of another room's switch: two-way, both locked", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 }); // device-1, A
    plan = switchOn(plan, "wall-face-3", 500); // device-2, A: gang 1 proposed to device-1
    plan = switchOn(plan, "wall-face-6", 500); // device-3, B
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-3", gang: 1, lightIds: ["device-1"] });
    expect(outputsOf(plan)).toEqual(["device-2:1+device-3:1 -> device-1 (locked)"]);
  });

  it("never proposes a light a locked output already controls", () => {
    let plan = ceiling(base, { x: 1000, y: 1500 }); // device-1, A
    plan = ceiling(plan, { x: 2000, y: 1500 }); // device-2, A
    plan = switchOn(plan, "wall-face-6", 500); // device-3, B
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-3", gang: 1, lightIds: ["device-1"] });
    plan = switchOn(plan, "wall-face-3", 500); // device-4, A: gets only the light no pin holds
    expect(outputsOf(plan)).toEqual(["device-3:1 -> device-1 (locked)", "device-4:1 -> device-2"]);
    plan = applyEdit(plan, {
      type: "setSwitchLink",
      deviceId: "device-3",
      gang: 1,
      lightIds: ["device-1", "device-2"],
    });
    // Every light in A is locked elsewhere, so A's switch controls none.
    expect(outputsOf(plan)).toEqual(["device-3:1 -> device-1 device-2 (locked)"]);
    expect(warningsOf(plan, "switch-gang-unlinked")).toEqual(["device-4 gang 1"]);
  });

  it("links a second gang, clearing its Warning", () => {
    let plan = ceiling(base, { x: 1000, y: 1500 }); // device-1
    plan = ceiling(plan, { x: 2000, y: 1500 }); // device-2
    plan = switchOn(plan, "wall-face-3", 500, 2); // device-3
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-3", gang: 1, lightIds: ["device-1"] });
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-3", gang: 2, lightIds: ["device-2"] });
    expect(outputsOf(plan)).toEqual(["device-3:1 -> device-1 (locked)", "device-3:2 -> device-2 (locked)"]);
    expect(warningsOf(plan, "switch-gang-unlinked")).toEqual([]);
  });

  it("keeps a gang locked to no light unlinked, even when a light is added to its room", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 }); // device-1
    plan = switchOn(plan, "wall-face-3", 500); // device-2
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-2", gang: 1, lightIds: [] });
    plan = ceiling(plan, { x: 1000, y: 1000 });
    expect(outputsOf(plan)).toEqual(["device-2:1 ->  (locked)"]);
    expect(warningsOf(plan, "switch-gang-unlinked")).toEqual(["device-2 gang 1"]);
  });

  it("moves a switch to the Circuit of the lights it controls", () => {
    let plan = setType(base, B, "kitchen");
    plan = ceiling(plan, { x: 5000, y: 1500 }); // device-1, kitchen light
    plan = switchOn(plan, "wall-face-3", 500); // device-2, switch in A ("other")
    expect(circuitOf(plan, "device-2")).not.toBe(circuitOf(plan, "device-1"));
    plan = applyEdit(plan, { type: "setSwitchLink", deviceId: "device-2", gang: 1, lightIds: ["device-1"] });
    expect(circuitOf(plan, "device-2")).toBe(circuitOf(plan, "device-1"));
    expect(plan.switchedOutputs[0]!.circuitId).toBe(circuitOf(plan, "device-1"));
  });

  it("refuses a gang the switch does not have, and a device that is not a light", () => {
    let plan = ceiling(base, { x: 1500, y: 1500 });
    plan = switchOn(plan, "wall-face-3", 500);
    expect(() =>
      applyEdit(plan, { type: "setSwitchLink", deviceId: "device-2", gang: 2, lightIds: [] }),
    ).toThrow();
    expect(() =>
      applyEdit(plan, { type: "setSwitchLink", deviceId: "device-2", gang: 1, lightIds: ["device-2"] }),
    ).toThrow();
  });
});

describe("Toggling one light of a gang's link (picking on the plan)", () => {
  const box = (space: string) => `box:${space}:room-junction:1.5`;
  /** The cables that carry the switched line of a switch gang's output, as `kind from → to`. */
  const switchedLineOf = (plan: Plan, deviceId: string, gang: number) => {
    const output = plan.switchedOutputs.find((o) =>
      o.switches.some((s) => s.deviceId === deviceId && s.gang === gang),
    )!;
    const cores = cableCores(plan);
    return plan.cables
      .filter((c) => cores.get(c.id)!.cores.some((x) => x.role === "Ls" && x.outputId === output.id))
      .map((c) => `${c.kind} ${c.from} → ${c.to}`)
      .sort();
  };

  it("links another room's light, locked, with the switched line run to it from the switch's side; a second toggle unlinks it", () => {
    let plan = door(base, "wall-face-2", 1500); // between A and B: both boxes above it
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "board",
      mount: "wall",
      wallFaceId: "wall-face-4",
      offsetMm: 1500,
    }); // device-1, A
    plan = ceiling(plan, { x: 1500, y: 1500 }); // device-2, A
    plan = ceiling(plan, { x: 5200, y: 1500 }); // device-3, B: no switch there
    plan = switchOn(plan, "wall-face-3", 500); // device-4, A
    expect(switchLinks(plan).get("device-4:1")).toEqual({ lightIds: ["device-2"], locked: false });
    expect(switchedLineOf(plan, "device-4", 1)).toEqual([
      `chain-hop ${box(A)} → device-2`,
      `switch-cable ${box(A)} → device-4`,
    ]);

    plan = applyEdit(plan, toggleSwitchLink(plan, "device-4", 1, "device-3"));
    expect(switchLinks(plan).get("device-4:1")).toEqual({ lightIds: ["device-2", "device-3"], locked: true });
    expect(warningsOf(plan, "light-not-switched")).toEqual([]);
    // From the switch's box, over the Hub link into B's box and down B's chain to the light.
    expect(switchedLineOf(plan, "device-4", 1)).toEqual([
      `chain-hop ${box(A)} → device-2`,
      `chain-hop ${box(B)} → device-3`,
      `hub-link ${box(A)} → ${box(B)}`,
      `switch-cable ${box(A)} → device-4`,
    ]);

    plan = applyEdit(plan, toggleSwitchLink(plan, "device-4", 1, "device-3"));
    expect(switchLinks(plan).get("device-4:1")).toEqual({ lightIds: ["device-2"], locked: true });
    expect(switchedLineOf(plan, "device-4", 1)).toEqual([
      `chain-hop ${box(A)} → device-2`,
      `switch-cable ${box(A)} → device-4`,
    ]);
    expect(warningsOf(plan, "light-not-switched")).toEqual(["device-3"]);
  });
});

describe("Add switch", () => {
  const added = (before: Plan, after: Plan) =>
    after.devices.find((d) => !before.devices.some((x) => x.id === d.id))!;

  it("places a switch beside the light's room door at 1050 mm, linked to the light", () => {
    let plan = door(base, "wall-face-2", 1500); // between A and B
    plan = ceiling(plan, { x: 1500, y: 1500 }); // device-1, A
    const next = applyEdit(plan, { type: "addSwitch", lightId: "device-1" });
    const sw = added(plan, next);
    expect(sw).toMatchObject({
      type: "switch",
      mount: "wall",
      wallFaceId: "wall-face-2",
      heightMm: 1050,
      spaceId: A,
    });
    // 150 mm from a jamb of the 900 mm door centred at 1500.
    expect([900, 2100]).toContain(sw.mount === "ceiling" ? -1 : sw.offsetMm);
    expect(warningsOf(next, "light-not-switched")).toEqual([]);
    expect(addSwitchSpot(plan, "device-1")).toMatchObject({ spaceId: A, where: "door" });
  });

  it("uses the wall nearest the entrance in a room with no door", () => {
    let plan = door(base, "wall-face-1", 1500); // the entrance, into A
    plan = ceiling(plan, { x: 5000, y: 1500 }); // device-1, B
    const next = applyEdit(plan, { type: "addSwitch", lightId: "device-1" });
    const sw = added(plan, next);
    expect(sw).toMatchObject({ wallFaceId: "wall-face-8", heightMm: 1050, spaceId: B });
    expect(warningsOf(next, "light-not-switched")).toEqual([]);
    expect(addSwitchSpot(plan, "device-1")).toMatchObject({ where: "nearest-entrance" });
  });

  it("puts an outdoor light's switch inside beside the entrance, linked to that light alone", () => {
    let plan = door(base, "wall-face-1", 1500); // the entrance, into A
    plan = ceiling(plan, { x: 1500, y: 1500 }); // device-1, A's own light
    plan = applyEdit(plan, {
      type: "addDevice",
      deviceType: "light-wall",
      mount: "exterior-wall",
      wallFaceId: "wall-face-9",
      offsetMm: 4000,
    }); // device-2, outdoor
    expect(warningsOf(plan, "light-not-switched")).toEqual(["device-1", "device-2"]);
    const next = applyEdit(plan, { type: "addSwitch", lightId: "device-2" });
    const sw = added(plan, next);
    expect(sw).toMatchObject({ wallFaceId: "wall-face-1", heightMm: 1050, spaceId: A });
    expect(outputsOf(next)).toEqual([`${sw.id}:1 -> device-2 (locked)`]);
    expect(warningsOf(next, "light-not-switched")).toEqual(["device-1"]);
    expect(addSwitchSpot(plan, "device-2")).toMatchObject({ spaceId: A, where: "entrance" });
  });
});
