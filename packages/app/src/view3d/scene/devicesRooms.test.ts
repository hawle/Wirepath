import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildScene } from "./buildScene.ts";
import { deviceBoxSize } from "./layers/devices.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";
import { tagOf } from "./tags.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
const loop = (...pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));
const grey = new THREE.Color(0.5, 0.5, 0.5);
const palette: Palette = {
  paper: grey,
  slab: grey,
  wall: grey,
  ceiling: grey,
  glass: grey,
  room: grey,
  device: grey,
  accent: grey,
  warn: grey,
  trunk: grey,
  avoid: grey,
  keepout: grey,
  linked: grey,
};
const materials = materialsFor(palette);

// jsdom has no 2D canvas: the symbol textures stay blank, which is all these tests need.
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

function addBox(plan: Plan, levelId: string): Plan {
  let next = applyEdit(plan, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(0, 0), P(6000, 0), P(6000, 4000), P(0, 4000)),
  });
  next = applyEdit(next, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(200, 200), P(5800, 200), P(5800, 3800), P(200, 3800)),
  });
  return applyEdit(next, { type: "addRoom", levelId, point: P(3000, 2000), name: "Room" });
}

/**
 * Ground floor (ceiling 2700) with a socket on the inner south face (wall-face-5) at 1000 along,
 * 300 up; a socket on the outer south face (wall-face-1) at 3000, 1200 up; a ceiling light at
 * (3000, 2000); a Room divider across the room. First floor with a room whose south face is gone.
 */
let plan: Plan;
beforeAll(async () => {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, { type: "addLevel", level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 } });
  p = addBox(p, "level-1");
  p = applyEdit(p, { type: "addLevel", level: { name: "First", elevationMm: 3000, ceilingHeightMm: 2500 } });
  p = addBox(p, "level-2");
  p = applyEdit(p, {
    type: "addDevice",
    deviceType: "socket",
    mount: "wall",
    wallFaceId: "wall-face-5",
    offsetMm: 1000,
    heightMm: 300,
  });
  p = applyEdit(p, {
    type: "addDevice",
    deviceType: "socket",
    mount: "exterior-wall",
    wallFaceId: "wall-face-1",
    offsetMm: 3000,
    heightMm: 1200,
  });
  p = applyEdit(p, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: P(3000, 2000),
  });
  p = applyEdit(p, { type: "addRoomDivider", levelId: "level-1", polyline: [P(3000, 200), P(3000, 3800)] });
  p = applyEdit(p, { type: "deleteWallFaces", faceIds: ["wall-face-13"] });
  plan = p;
});

const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
const round = (v: number) => +v.toFixed(3);

describe("devices", () => {
  it("has one box per device, tagged, on its Level, with a symbol material on its front", () => {
    const build = buildScene(plan, materials);
    expect(plan.devices).toHaveLength(3);
    for (const device of plan.devices) {
      const mesh = build.root.getObjectByName(`device:${device.id}`) as THREE.Mesh;
      expect(mesh, device.id).toBeDefined();
      expect(tagOf(mesh)).toMatchObject({ kind: "device", id: device.id, levelId: "level-1" });
      expect(build.pickables).toContain(mesh);
      expect(build.boxes.has(device.id)).toBe(true);
      const mats = mesh.material as THREE.Material[];
      expect(mats).toHaveLength(6);
      expect(new Set(mats).size).toBe(2); // the plain body and the symbol face
    }
  });

  it("shares one symbol material between devices with the same symbol", () => {
    const build = buildScene(plan, materials);
    const sockets = plan.devices.filter((d) => d.type === "socket");
    const front = (id: string) =>
      ((build.root.getObjectByName(`device:${id}`) as THREE.Mesh).material as THREE.Material[])[4];
    expect(front(sockets[0]!.id)).toBe(front(sockets[1]!.id));
  });

  it("stands a room-side wall device flat on its face at its height, facing into the room", () => {
    const build = buildScene(plan, materials);
    const mesh = build.root.getObjectByName(`device:${plan.devices[0]!.id}`) as THREE.Mesh;
    const b = box(mesh);
    // 68 x 68 x 40 at x 1200, height 300, from the face (y 200) 40 into the room.
    expect([b.min.x, b.max.x].map(round)).toEqual([1.166, 1.234]);
    expect([b.min.y, b.max.y].map(round)).toEqual([0.266, 0.334]);
    expect([b.min.z, b.max.z].map(round)).toEqual([0.2, 0.24]);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
    expect([front.x, front.z].map(round)).toEqual([0, 1]);
  });

  it("faces an exterior-wall device out of the building", () => {
    const build = buildScene(plan, materials);
    const mesh = build.root.getObjectByName(`device:${plan.devices[1]!.id}`) as THREE.Mesh;
    const b = box(mesh);
    expect([b.min.z, b.max.z].map(round).map((v) => v + 0)).toEqual([-0.04, 0]);
    expect(round((b.min.y + b.max.y) / 2)).toBe(1.2);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
    expect(round(front.z)).toBe(-1);
  });

  it("hangs a ceiling device from its Level's ceiling", () => {
    const build = buildScene(plan, materials);
    const mesh = build.root.getObjectByName(`device:${plan.devices[2]!.id}`) as THREE.Mesh;
    const b = box(mesh);
    expect([b.min.x, b.max.x].map(round)).toEqual([2.85, 3.15]);
    expect([b.min.z, b.max.z].map(round)).toEqual([1.85, 2.15]);
    expect([b.min.y, b.max.y].map(round)).toEqual([2.6, 2.7]);
    // The symbol is on the underside.
    expect((mesh.material as THREE.Material[])[3]).not.toBe(materials.deviceBody);
  });

  it("sizes boxes per kind in code; a socket or switch one box (71 mm) per gang, less a gap", () => {
    expect(deviceBoxSize("socket", false)).toEqual({ width: 68, height: 68, depth: 40 });
    expect(deviceBoxSize("switch", false, 2)).toEqual({ width: 139, height: 68, depth: 40 });
    expect(deviceBoxSize("light", true)).toEqual({ width: 300, height: 300, depth: 100 });
    expect(deviceBoxSize("light", false)).toEqual({ width: 200, height: 200, depth: 100 });
    expect(deviceBoxSize("board", false)).toEqual({ width: 600, height: 900, depth: 150 });
    expect(deviceBoxSize("appliance", false)).toEqual({ width: 600, height: 600, depth: 600 });
    // In a Device group any other kind is drawn as its one box, so its neighbours one box away clear it.
    expect(deviceBoxSize("light", false, 1, true)).toEqual({ width: 68, height: 68, depth: 100 });
    expect(deviceBoxSize("appliance", false, 1, true)).toEqual({ width: 68, height: 68, depth: 100 });
  });

  it("draws each member of a Device group at its own spot, no two boxes overlapping", () => {
    const at = (deviceType: string, offsetMm: number, groupWith?: string) =>
      ({
        type: "addDevice",
        deviceType,
        mount: "wall",
        wallFaceId: "wall-face-5",
        offsetMm,
        ...(groupWith === undefined ? {} : { groupWith }),
      }) as const;
    const grouped = [
      // Vertical: a switch onto the socket (device-1), then another socket just above it.
      at("switch", 1000, "device-1"),
      at("socket", 1000, "device-1"),
      // Horizontal: three sockets side by side, the middle one a 2-gang.
      at("socket", 3000),
      at("socket", 3100, "device-6"),
      { type: "updateDevice", deviceId: "device-7", changes: { overrides: { gangs: 2 } } } as const,
      at("socket", 3200, "device-7"),
      // A wall light onto each: above the Vertical one, beside the Horizontal one.
      at("light-wall", 1000, "device-1"),
      at("light-wall", 3300, "device-8"),
    ].reduce(applyEdit, plan);
    expect(grouped.deviceGroups.map((g) => [g.alignment, g.deviceIds.length])).toEqual([
      ["vertical", 4],
      ["horizontal", 4],
    ]);
    const build = buildScene(grouped, materials);
    for (const group of grouped.deviceGroups) {
      const members = group.deviceIds.map((id) => build.boxes.get(id)!);
      members.forEach((a, i) =>
        members.forEach((b, j) => {
          if (i < j)
            expect(a.intersectsBox(b), `${group.deviceIds[i]} and ${group.deviceIds[j]}`).toBe(false);
        }),
      );
    }
  });

  it("reuses nothing it should not: the same Plan builds the same boxes", () => {
    const a = buildScene(plan, materials);
    const b = buildScene(plan, materials);
    expect(b.boxes.get(plan.devices[0]!.id)).toEqual(a.boxes.get(plan.devices[0]!.id));
  });
});

describe("room floors and dividers", () => {
  it("draws a floor only for enclosed rooms", () => {
    const build = buildScene(plan, materials);
    const rooms = plan.spaces.filter((s) => s.kind === "room");
    const enclosed = rooms.filter((s) => s.levelId === "level-1");
    const open = rooms.filter((s) => s.levelId === "level-2");
    expect(enclosed.length).toBeGreaterThan(0);
    expect(open.length).toBe(1);
    for (const room of enclosed) {
      const floor = build.root.getObjectByName(`room:${room.id}`) as THREE.Mesh;
      expect(floor, room.id).toBeDefined();
      expect(floor.material).toBe(materials.roomFloor);
      expect(tagOf(floor)).toMatchObject({ kind: "room", id: room.id, levelId: "level-1" });
      expect(round(box(floor).min.y)).toBeGreaterThanOrEqual(0);
      expect(round(box(floor).max.y)).toBeLessThan(0.02);
    }
    for (const room of open) expect(build.root.getObjectByName(`room:${room.id}`)).toBeUndefined();
  });

  it("draws a Room divider as a line on the floor", () => {
    const build = buildScene(plan, materials);
    const divider = plan.roomDividers[0]!;
    const line = build.root.getObjectByName(`divider:${divider.id}`) as THREE.Line;
    expect(line).toBeInstanceOf(THREE.Line);
    expect(line.material).toBe(materials.divider);
    const b = box(line);
    expect([b.min.x, b.max.x].map(round)).toEqual([3, 3]);
    expect([b.min.z, b.max.z].map(round)).toEqual([0.2, 3.8]);
    expect(b.min.y).toBeLessThan(0.02);
  });
});
