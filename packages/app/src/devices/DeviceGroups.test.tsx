import { applyEdit, createMemoryFolder, createProject, type Edit, type Plan } from "@wirepath/engine";
import { act, render } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { deviceAt } from "../canvas/hitTest.ts";
import { sessionStore } from "../session/store.ts";
import { DevicesLayer } from "./DevicesLayer.tsx";

/**
 * One Level with a 4000 x 3000 Kitchen of single faces; wall-face-1 is its top (y = 0, x 0 to
 * 4000), facing down into the room.
 */
let room: Plan;
beforeAll(async () => {
  const empty = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  let p = applyEdit(empty, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: [
      { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } },
      { a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 } },
      { a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 } },
      { a: { x: 0, y: 3000 }, b: { x: 0, y: 0 } },
    ],
  });
  room = applyEdit(p, { type: "addRoom", levelId: "level-1", point: { x: 2000, y: 1500 }, name: "Kitchen" });
});

const socket: Edit = {
  type: "addDevice",
  deviceType: "socket",
  mount: "wall",
  wallFaceId: "wall-face-1",
  offsetMm: 1000,
};
const joining = (deviceType: string): Edit => ({
  type: "addDevice",
  deviceType,
  mount: "wall",
  wallFaceId: "wall-face-1",
  offsetMm: 1000,
  groupWith: "device-1",
});
const build = (...edits: Edit[]) => edits.reduce(applyEdit, room);

/** Draw the Level at 0.1 px/mm with these devices selected. */
function draw(plan: Plan, selected: string[] = []) {
  const state = sessionStore.getState();
  state.closeProject();
  state.openProject({ plan } as never);
  act(() => sessionStore.getState().select(selected.map((id) => ({ kind: "device" as const, id }))));
  return render(
    <svg>
      <DevicesLayer plan={plan} levelId="level-1" scale={0.1} />
    </svg>,
  ).container;
}

const icons = (c: HTMLElement) =>
  [...c.querySelectorAll("[data-group-icon]")].map((g) => g.getAttribute("data-group-icon"));
const count = (c: HTMLElement) => c.querySelector("[data-group-count]")?.textContent ?? null;
const labels = (c: HTMLElement) =>
  [...c.querySelectorAll("text")].map((t) => t.textContent).filter((t) => /mm$/.test(t ?? ""));

describe("a Device group on the plan", () => {
  it("is one outline with one symbol and a count when every member is the same kind", () => {
    const c = draw(build(socket, joining("socket")));
    expect(c.querySelectorAll("[data-device-group]")).toHaveLength(1);
    expect(icons(c)).toEqual(["device-1 device-2"]);
    expect(count(c)).toBe("2");
    // The members are not drawn one by one as well.
    expect(c.querySelectorAll("[data-device]")).toHaveLength(0);
  });

  it("counts positions: a 2-gang socket and a socket make 3", () => {
    const plan = build(
      socket,
      { type: "updateDevice", deviceId: "device-1", changes: { overrides: { gangs: 2 } } },
      joining("socket"),
    );
    expect(count(draw(plan))).toBe("3");
  });

  it("shows one icon per member when the kinds are mixed", () => {
    const c = draw(build(socket, joining("switch")));
    expect(icons(c)).toEqual(["device-1", "device-2"]);
    expect(count(c)).toBeNull();
    // A wall light onto that socket: each member draws its own symbol.
    expect(icons(draw(build(socket, joining("switch"), joining("light-wall"))))).toEqual([
      "device-1",
      "device-2",
      "device-3",
    ]);
  });

  it("counts members of a kind with no gangs one each: two wall lights make 2", () => {
    const light: Edit = { ...socket, deviceType: "light-wall" } as Edit;
    expect(count(draw(build(light, joining("light-wall"))))).toBe("2");
  });

  it("shows the heights when selected: one for Horizontal, each member's for Vertical", () => {
    expect(labels(draw(build(socket, joining("socket"))))).toEqual([]);
    expect(labels(draw(build(socket, joining("socket")), ["device-1", "device-2"]))).toEqual(["300 mm"]);
    expect(labels(draw(build(socket, joining("switch")), ["device-1", "device-2"]))).toEqual([
      "300 mm · 1050 mm",
    ]);
  });
});

describe("a click on a Device group", () => {
  it("hits the group anywhere in its outline", () => {
    const plan = build(socket, joining("switch"));
    // The two icons stand out from the face, one beyond the other: 16 px apart at 0.1 px/mm.
    const radius = 11 / 0.1;
    expect(deviceAt(plan, "level-1", { x: 1000, y: 70 }, radius)).toBe("device-1");
    expect(deviceAt(plan, "level-1", { x: 1000, y: 230 }, radius)).toBe("device-1");
    expect(deviceAt(plan, "level-1", { x: 1000, y: 400 }, radius)).toBeNull();
  });
});
