import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildScene } from "./buildScene.ts";
import { createIsolateFade } from "./isolate.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
const loop = (...pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));
const grey = new THREE.Color(0.5, 0.5, 0.5);
const palette = Object.fromEntries(
  [
    "paper",
    "slab",
    "wall",
    "ceiling",
    "glass",
    "room",
    "device",
    "accent",
    "warn",
    "trunk",
    "avoid",
    "keepout",
  ].map((k) => [k, grey]),
) as unknown as Palette;
const materials = materialsFor(palette);

vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

/**
 * Two rooms side by side on the ground floor: A (200–3900) and B (4100–7800), a 200 mm partition
 * between them, a ceiling light in each. Faces: 1–4 the outside, 5–8 room A (6 its east face, on
 * the partition), 9–12 room B (10 its east face, on the outer east Wall).
 */
let plan: Plan;
let roomA: string;
let roomB: string;
beforeAll(async () => {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, { type: "addLevel", level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 } });
  const levelId = "level-1";
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(0, 0), P(8000, 0), P(8000, 4000), P(0, 4000)),
  });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(200, 200), P(3900, 200), P(3900, 3800), P(200, 3800)),
  });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(4100, 200), P(7800, 200), P(7800, 3800), P(4100, 3800)),
  });
  p = applyEdit(p, { type: "addRoom", levelId, point: P(2000, 2000), name: "A" });
  p = applyEdit(p, { type: "addRoom", levelId, point: P(6000, 2000), name: "B" });
  for (const x of [2000, 6000])
    p = applyEdit(p, {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId,
      position: P(x, 2000),
    });
  plan = p;
  roomA = plan.spaces.find((s) => s.kind === "room" && s.name === "A")!.id;
  roomB = plan.spaces.find((s) => s.kind === "room" && s.name === "B")!.id;
});

/** Whether every material on an object is a faded one. */
const faded = (o: THREE.Object3D | undefined) => {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[];
  return (Array.isArray(m) ? m : [m]).every((x) => x.userData.isolateFaded === true);
};
const wallWith = (faceId: string) => plan.walls.find((w) => w.faceIds.includes(faceId as never))!.id;
const wallFill = (root: THREE.Object3D, wallId: string) =>
  root.getObjectByName(`wall:${wallId}`)!.children.find((c) => c instanceof THREE.Mesh);
const deviceIn = (spaceId: string) => plan.devices.find((d) => d.spaceId === spaceId)!.id;

describe("Isolate a room in 3D", () => {
  it("fades everything outside the room and keeps the room, its devices and its Walls", () => {
    const build = buildScene(plan, materials);
    const fade = createIsolateFade();
    fade.apply(build, plan, roomA);
    const at = (name: string) => build.root.getObjectByName(name);
    expect(faded(at(`room:${roomA}`))).toBe(false);
    expect(faded(at(`room:${roomB}`))).toBe(true);
    expect(faded(at(`device:${deviceIn(roomA)}`))).toBe(false);
    expect(faded(at(`device:${deviceIn(roomB)}`))).toBe(true);
    expect(faded(wallFill(build.root, wallWith("wall-face-6")))).toBe(false); // the partition
    expect(faded(wallFill(build.root, wallWith("wall-face-8")))).toBe(false); // A's west Wall
    expect(faded(wallFill(build.root, wallWith("wall-face-10")))).toBe(true); // B's east Wall
  });

  it("frames the room: the box it returns holds the room and not the other one", () => {
    const build = buildScene(plan, materials);
    const box = createIsolateFade().apply(build, plan, roomA)!;
    expect(box.containsPoint(new THREE.Vector3(2, 1, 2))).toBe(true);
    expect(box.containsPoint(new THREE.Vector3(6, 1, 2))).toBe(false);
    expect(box.max.y).toBeCloseTo(2.7); // up to the Walls' top
  });

  it("puts every material back when cleared, and on a new isolate", () => {
    const build = buildScene(plan, materials);
    const fade = createIsolateFade();
    const lightB = build.root.getObjectByName(`device:${deviceIn(roomB)}`) as THREE.Mesh;
    const before = lightB.material;
    fade.apply(build, plan, roomA);
    expect(lightB.material).not.toBe(before);
    fade.apply(build, plan, roomB);
    expect(lightB.material).toBe(before);
    fade.clear();
    expect(faded(build.root.getObjectByName(`room:${roomA}`))).toBe(false);
  });

  it("does nothing for a room that is gone", () => {
    const build = buildScene(plan, materials);
    expect(createIsolateFade().apply(build, plan, "space-gone")).toBeNull();
    expect(faded(build.root.getObjectByName(`room:${roomB}`))).toBe(false);
  });
});
