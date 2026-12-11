import { beforeAll, describe, expect, it } from "vitest";
import {
  applyEdit,
  bom,
  createMemoryFolder,
  createProject,
  DEVICE_BOX_PITCH_MM,
  type FrameRow,
  type Plan,
} from "../src/index.ts";

/*
 * The BOM's frames (Device groups, #320): a plain socket or switch has a frame of its gangs; a
 * Horizontal group one frame with a position per gang of its sockets and switches; Vertical members
 * whose boxes touch share one vertical frame; a wall light or appliance has no frame.
 */

let base: Plan;
beforeAll(async () => {
  let plan = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  plan = applyEdit(plan, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  plan = applyEdit(plan, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
      { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
      { a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 } },
      { a: { x: 0, y: 3000 }, b: { x: 0, y: 0 } },
    ],
  });
  base = applyEdit(plan, {
    type: "addRoom",
    levelId: "level-1",
    point: { x: 2000, y: 1500 },
    name: "Kitchen",
  });
});

const place = (
  plan: Plan,
  deviceType: string,
  offsetMm: number,
  extra: { groupWith?: string; heightMm?: number } = {},
) =>
  applyEdit(plan, {
    type: "addDevice",
    deviceType,
    mount: "wall",
    wallFaceId: "wall-face-1",
    offsetMm,
    ...(extra.heightMm === undefined ? {} : { heightMm: extra.heightMm }),
    ...(extra.groupWith === undefined ? {} : { groupWith: extra.groupWith }),
  });
const setHeight = (plan: Plan, deviceId: string, heightMm: number) =>
  applyEdit(plan, { type: "updateDevice", deviceId, changes: { heightMm } });
const frames = (plan: Plan) =>
  bom(plan).devices.frames.map(
    (f: FrameRow) => `${f.orientation} ${f.positions}${f.ip44 ? " IP44" : ""} x${f.count}`,
  );

describe("BOM: frames", () => {
  it("gives a plain socket or switch a frame of its gangs", () => {
    let plan = place(place(place(base, "socket", 500), "socket", 1500), "switch", 2500);
    plan = applyEdit(plan, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { overrides: { gangs: 2 } },
    });
    expect(frames(plan)).toEqual(["horizontal 1 x2", "horizontal 2 x1"]);
    expect(bom(plan).devices.totalFrames).toBe(3);
  });

  it("gives a Horizontal socket + switch group one 2-position frame and keeps both inserts", () => {
    // Different kinds start Vertical; a Horizontal one is set by hand here (the Inspector edit is #318).
    const apart = place(place(base, "socket", 1000, { heightMm: 1100 }), "switch", 1071, {
      heightMm: 1100,
    });
    const plan: Plan = {
      ...apart,
      deviceGroups: [
        { id: "device-group-1", arrangement: "horizontal", deviceIds: ["device-1", "device-2"] },
      ],
    };
    expect(frames(plan)).toEqual(["horizontal 2 x1"]);
    expect(bom(plan).devices.devices.map((d) => `${d.kind} ${d.gangs} x${d.count}`)).toEqual([
      "socket 1 x1",
      "switch 1 x1",
    ]);
  });

  it("counts the gangs of a Horizontal group's members, and leaves a wall light out of the frame", () => {
    let plan = place(base, "socket", 1000, { heightMm: 1100 });
    plan = place(plan, "socket", 1050, { groupWith: "device-1" });
    plan = place(plan, "light-wall", 1100, { groupWith: "device-1" });
    expect(plan.deviceGroups[0]?.deviceIds).toHaveLength(3);
    expect(frames(plan)).toEqual(["horizontal 2 x1"]);
  });

  it("gives Vertical members apart a frame each (socket 40 cm, switch 140 cm)", () => {
    const plan = place(place(base, "socket", 1000, { heightMm: 400 }), "switch", 1000, {
      groupWith: "device-1",
    });
    const apart = setHeight(plan, "device-2", 1400);
    expect(apart.deviceGroups[0]?.arrangement).toBe("vertical");
    expect(frames(apart)).toEqual(["horizontal 1 x2"]);
  });

  it("gives Vertical members whose boxes touch one vertical frame", () => {
    const plan = place(place(base, "socket", 1000, { heightMm: 400 }), "switch", 1000, {
      groupWith: "device-1",
    });
    const touching = setHeight(plan, "device-2", 400 + DEVICE_BOX_PITCH_MM);
    expect(frames(touching)).toEqual(["vertical 2 x1"]);
    const almost = setHeight(plan, "device-2", 400 + DEVICE_BOX_PITCH_MM + 1);
    expect(frames(almost)).toEqual(["horizontal 1 x2"]);
  });

  it("gives a wall light or a hardwired appliance no frame", () => {
    const plan = place(place(base, "light-wall", 1000), "boiler", 3000);
    expect(frames(plan)).toEqual([]);
  });

  it("gives a socket-ending appliance (a dishwasher) a frame for its socket insert, plain or grouped", () => {
    const plain = place(base, "dishwasher", 1000);
    expect(bom(plain).devices.devices.map((d) => `${d.kind} ${d.gangs} x${d.count}`)).toEqual([
      "socket 1 x1",
    ]);
    expect(frames(plain)).toEqual(["horizontal 1 x1"]);
    // Beside a socket (another kind: Vertical, one box apart) the two boxes touch: one vertical frame.
    let grouped = place(base, "socket", 1000, { heightMm: 300 });
    grouped = place(grouped, "dishwasher", 1000, { groupWith: "device-1" });
    expect(grouped.deviceGroups[0]?.arrangement).toBe("vertical");
    expect(frames(grouped)).toEqual(["vertical 2 x1"]);
    // Set hardwired, it has a Connection box and no insert, so no frame position.
    const hardwired = applyEdit(grouped, {
      type: "updateDevice",
      deviceId: "device-2",
      changes: { overrides: { ending: "hardwired" } },
    });
    expect(frames(hardwired)).toEqual(["horizontal 1 x1"]);
  });
});
