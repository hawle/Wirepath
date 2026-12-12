import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import { beforeAll, describe, expect, it } from "vitest";
import { placementAt } from "./placement.ts";

/**
 * One Level (ceiling 2700) with a Kitchen: a 4000 x 3000 room whose walls are paired two-face Walls
 * 200 mm thick (the inner faces form the rectangle 0..4000 x 0..3000 inside the outer ring).
 */
let plan: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  let p = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  const ring = (x0: number, y0: number, x1: number, y1: number) => [
    { a: { x: x0, y: y0 }, b: { x: x1, y: y0 } },
    { a: { x: x1, y: y0 }, b: { x: x1, y: y1 } },
    { a: { x: x1, y: y1 }, b: { x: x0, y: y1 } },
    { a: { x: x0, y: y1 }, b: { x: x0, y: y0 } },
  ];
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [...ring(0, 0, 4000, 3000), ...ring(-200, -200, 4200, 3200)],
  });
  plan = applyEdit(p, { type: "addRoom", levelId: "level-1", point: { x: 2000, y: 1500 }, name: "Kitchen" });
});

const type = (id: string) => plan.catalog.deviceTypes.find((d) => d.id === id)!;
const place = (id: string, x: number, y: number, extra: { scale?: number; alt?: boolean } = {}) =>
  placementAt(plan, "level-1", type(id), { point: { x, y }, scale: 0.1, alt: false, ...extra });

describe("where a device goes", () => {
  it("puts a socket on the inner face near the pointer, at the catalog height, in 5 cm steps", () => {
    const { edit, ghost, refusal } = place("socket", 1230, 90);
    expect(refusal).toBeNull();
    expect(edit).toEqual({
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: "wall-face-1",
      offsetMm: 1250,
      heightMm: 300,
    });
    expect(ghost).toMatchObject({ mount: "wall", faceId: "wall-face-1", offsetMm: 1250 });
  });

  it("takes whole millimetres along the face with Alt held", () => {
    expect(place("socket", 1230, 90, { alt: true }).edit).toMatchObject({ offsetMm: 1230 });
  });

  it("puts a ceiling light inside a room, at the pointer, snapping to the room centre", () => {
    const free = place("light-ceiling", 1000, 1000);
    expect(free.edit).toEqual({
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position: { x: 1000, y: 1000 },
    });
    expect(place("light-ceiling", 2010, 1480).edit).toMatchObject({ position: { x: 2000, y: 1500 } });
    expect(place("light-ceiling", 2010, 1480).ghost?.snap?.kind).toBe("centre");
  });

  it("puts a ceiling-only device in the room even near a face", () => {
    expect(place("light-ceiling", 1000, 120).edit).toMatchObject({ mount: "ceiling" });
  });

  it("refuses a wall-only device in the middle of a room, and anything outside", () => {
    expect(place("socket", 2000, 1500)).toMatchObject({ edit: null, refusal: expect.any(String) });
    expect(place("light-ceiling", 9000, 9000)).toMatchObject({ edit: null, refusal: expect.any(String) });
    expect(place("socket", 9000, 9000)).toMatchObject({ edit: null, refusal: expect.any(String) });
  });

  it("makes a click on an outer face an exterior-wall device at the catalog height", () => {
    const { edit, ghost, refusal } = place("socket", 2010, -190);
    expect(refusal).toBeNull();
    expect(edit).toEqual({
      type: "addDevice",
      deviceType: "socket",
      mount: "exterior-wall",
      wallFaceId: "wall-face-5",
      offsetMm: 2200,
      heightMm: 300,
    });
    expect(ghost).toMatchObject({ mount: "exterior-wall", faceId: "wall-face-5" });
    expect(place("light-wall", 2000, 3190).edit).toMatchObject({ mount: "exterior-wall" });
  });

  it("refuses a type that does not take an exterior wall on an outer face, with a hint", () => {
    const { edit, refusal } = place("switch", 2000, -190);
    expect(edit).toBeNull();
    expect(refusal).toMatch(/Switch cannot go on an outer Wall face/);
    expect(place("light-ceiling", 2000, -190).edit).toBeNull();
  });

  it("refuses a click outside the building that is not on an outer face, with a hint", () => {
    const { edit, refusal } = place("socket", 2000, -1500);
    expect(edit).toBeNull();
    expect(refusal).toMatch(/outer face/);
  });

  it("refuses a second main board, and a board on an outer face", () => {
    expect(place("board", 1000, 90).edit).toMatchObject({ mount: "wall", deviceType: "board" });
    expect(place("board", 2000, -190).edit).toBeNull();
    const withBoard = applyEdit(plan, {
      type: "addDevice",
      deviceType: "board",
      mount: "wall",
      wallFaceId: "wall-face-1",
      offsetMm: 500,
    });
    const second = placementAt(withBoard, "level-1", type("board"), {
      point: { x: 1000, y: 3010 },
      scale: 0.1,
      alt: false,
    });
    expect(second.edit).toBeNull();
    expect(second.refusal).toMatch(/main board/);
  });

  it("puts a device over an Opening 200 mm above its head; one below the sill keeps its height", () => {
    const withWindow = applyEdit(plan, {
      type: "addOpening",
      wallFaceId: "wall-face-1",
      openingType: "window-120",
      offsetMm: 1000,
    });
    const at = (id: string) =>
      placementAt(withWindow, "level-1", type(id), { point: { x: 1600, y: 90 }, scale: 0.1, alt: false });
    // A socket at 300 mm is below the 900 mm sill; a switch at 1050 mm would be inside the window
    // (sill 900, 1200 high), so it goes above its 2100 mm head: 2300 mm.
    expect(at("socket")).toMatchObject({ edit: { heightMm: 300 }, refusal: null });
    expect(at("switch")).toMatchObject({ edit: { heightMm: 2300 }, refusal: null });
  });
});

describe("placing a device by a wall device: a Device group", () => {
  /** The plan with a socket on the top inner face (wall-face-1), 1000 mm along it. */
  const withSocket = () =>
    applyEdit(plan, {
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: "wall-face-1",
      offsetMm: 1000,
    });
  const near = (p: Plan, id: string, x: number, alt = false) =>
    placementAt(p, "level-1", type(id), { point: { x, y: 90 }, scale: 0.1, alt });

  it("snaps a socket within about 10 cm of a socket beside it: the ghost shows the slot", () => {
    const { edit, ghost, refusal } = near(withSocket(), "socket", 1060);
    expect(refusal).toBeNull();
    expect(edit).toEqual({
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: "wall-face-1",
      offsetMm: 1071,
      groupWith: "device-1",
    });
    expect(ghost).toMatchObject({
      offsetMm: 1071,
      heightMm: 300,
      group: { alignment: "horizontal", deviceIds: ["device-1"], index: 1 },
    });
  });

  it("snaps a switch onto a socket on its line, at the switch's height", () => {
    const { edit, ghost } = near(withSocket(), "switch", 1040);
    expect(edit).toMatchObject({ offsetMm: 1000, groupWith: "device-1" });
    expect(edit).not.toHaveProperty("heightMm");
    expect(ghost).toMatchObject({
      offsetMm: 1000,
      heightMm: 1050,
      group: { alignment: "vertical", deviceIds: ["device-1"], index: 1 },
    });
  });

  it("snaps a wall light onto a switch: any wall device but the board groups", () => {
    const withSwitch = applyEdit(plan, {
      type: "addDevice",
      deviceType: "switch",
      mount: "wall",
      wallFaceId: "wall-face-1",
      offsetMm: 1000,
    });
    const { edit, ghost } = near(withSwitch, "light-wall", 1050);
    expect(edit).toMatchObject({ offsetMm: 1000, groupWith: "device-1" });
    expect(ghost).toMatchObject({ heightMm: 2000, group: { alignment: "vertical", index: 1 } });
    expect(near(withSwitch, "board", 1000).edit).not.toHaveProperty("groupWith");
  });

  it("places freely with Alt held, and further than about 10 cm away", () => {
    const alt = near(withSocket(), "socket", 1040, true);
    expect(alt.edit).toMatchObject({ offsetMm: 1040, heightMm: 300 });
    expect(alt.edit).not.toHaveProperty("groupWith");
    expect(alt.ghost).not.toHaveProperty("group");
    expect(near(withSocket(), "socket", 1150).edit).not.toHaveProperty("groupWith");
  });

  it("refuses a sixth position with a hint: a frame holds five", () => {
    let full = withSocket();
    for (let n = 0; n < 4; n++) {
      full = applyEdit(full, {
        type: "addDevice",
        deviceType: "socket",
        mount: "wall",
        wallFaceId: "wall-face-1",
        offsetMm: 2000,
        groupWith: "device-1",
      });
    }
    const { edit, ghost, refusal } = near(full, "socket", 1000);
    expect(edit).toBeNull();
    expect(refusal).toMatch(/frame holds 5/);
    expect(ghost).toMatchObject({ refusal: expect.stringMatching(/frame holds 5/) });
  });
});
