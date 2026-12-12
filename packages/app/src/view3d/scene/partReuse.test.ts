import { applyEdit, createMemoryFolder, createProject, wallId, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildScene, type SceneBuild } from "./buildScene.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";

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

// jsdom has no 2D canvas: the symbol textures stay blank.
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
 * Two boxes, one per Level (faces 1–8 on the ground floor, 9–16 above), a flat roof over the top
 * one, a socket on each Level's inner south face, a ceiling light and an Attic area.
 */
let plan: Plan;
beforeAll(async () => {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, { type: "addLevel", level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 } });
  p = addBox(p, "level-1");
  p = applyEdit(p, { type: "addLevel", level: { name: "First", elevationMm: 3000, ceilingHeightMm: 2500 } });
  p = addBox(p, "level-2");
  p = applyEdit(p, { type: "setRoof", levelId: "level-2", changes: { kind: "flat" } });
  for (const face of ["wall-face-5", "wall-face-13"])
    p = applyEdit(p, {
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: face,
      offsetMm: 1000,
      heightMm: 300,
    });
  p = applyEdit(p, {
    type: "addDevice",
    deviceType: "light-ceiling",
    mount: "ceiling",
    levelId: "level-1",
    position: P(3000, 2000),
  });
  p = applyEdit(p, {
    type: "addAtticArea",
    levelId: "level-2",
    kind: "trunk",
    polygon: [P(1000, 1000), P(2000, 1000), P(2000, 2000), P(1000, 2000)],
  });
  plan = p;
});

/** The IDs of the parts `next` built again instead of taking over from `previous`. */
const rebuilt = (previous: SceneBuild, next: SceneBuild) =>
  [...next.parts.values()].filter((part) => previous.parts.get(part.id) !== part).map((part) => part.id);

describe("part reuse", () => {
  it("rebuilds nothing for the same Plan", () => {
    const first = buildScene(plan, materials);
    const again = buildScene(plan, materials, { previous: first });
    expect(rebuilt(first, again)).toEqual([]);
    expect(again.parts.size).toBe(first.parts.size);
  });

  it("rebuilds one part when one device moves", () => {
    const first = buildScene(plan, materials);
    const device = plan.devices[0]!;
    const moved = applyEdit(plan, {
      type: "updateDevice",
      deviceId: device.id,
      changes: { offsetMm: 2000 },
    });
    const next = buildScene(moved, materials, { previous: first });
    expect(rebuilt(first, next)).toEqual([`part-device:${device.id}`]);
  });

  it("rebuilds only the touched Walls, their Level base and the roof when a face moves", () => {
    const first = buildScene(plan, materials);
    // The first floor's inner west face, 300 mm into the room, as the Select tool previews it:
    // the inner south and north faces follow its corners.
    const moved = applyEdit(plan, {
      type: "moveFace",
      faceId: "wall-face-16",
      distanceMm: 300,
      preview: true,
    });
    const next = buildScene(moved, materials, { previous: first });
    const walls = [
      ["wall-face-9", "wall-face-13"],
      ["wall-face-11", "wall-face-15"],
      ["wall-face-12", "wall-face-16"],
    ].map((faces) => `wall:${wallId(faces)}`);
    expect(rebuilt(first, next).sort()).toEqual([...walls, "base:level-2", "attic-floor", "roof"].sort());
  });

  it("rebuilds a device whose face moves, in its new place", () => {
    const first = buildScene(plan, materials);
    const device = plan.devices[1]!; // on the first floor's inner south face
    const moved = applyEdit(plan, {
      type: "moveFace",
      faceId: "wall-face-13",
      distanceMm: 300,
      preview: true,
    });
    const next = buildScene(moved, materials, { previous: first });
    expect(rebuilt(first, next)).toContain(`part-device:${device.id}`);
    expect(rebuilt(first, next)).not.toContain(`part-device:${plan.devices[0]!.id}`);
    const z = (b: SceneBuild) => b.boxes.get(device.id)!.getCenter(new THREE.Vector3()).z;
    expect(z(next) - z(first)).toBeCloseTo(0.3);
  });
});

describe("disposal", () => {
  /** Geometry of the builds so far that is not disposed, and the geometry the newest build draws. */
  function tracker() {
    const live = new Set<THREE.BufferGeometry>();
    return {
      add(build: SceneBuild) {
        build.root.traverse((o) => {
          const geometry = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
          if (geometry === undefined || live.has(geometry)) return;
          live.add(geometry);
          geometry.addEventListener("dispose", () => live.delete(geometry));
        });
      },
      live: () => live.size,
    };
  }
  const drawn = (build: SceneBuild) => {
    const all = new Set<THREE.BufferGeometry>();
    build.root.traverse((o) => {
      const geometry = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (geometry !== undefined) all.add(geometry);
    });
    return all.size;
  };

  it("keeps the geometry count flat over 100 previews of a device drag and a face drag", () => {
    const geometry = tracker();
    let build = buildScene(plan, materials);
    geometry.add(build);
    const start = geometry.live();
    for (let k = 1; k <= 100; k++) {
      const device = applyEdit(plan, {
        type: "updateDevice",
        deviceId: plan.devices[0]!.id,
        changes: { offsetMm: 1000 + k * 10 },
      });
      const face = applyEdit(plan, {
        type: "moveFace",
        faceId: "wall-face-16",
        distanceMm: k * 5,
        preview: true,
      });
      for (const next of [device, face]) {
        build = buildScene(next, materials, { previous: build });
        geometry.add(build);
      }
    }
    expect(geometry.live()).toBe(drawn(build));
    expect(geometry.live()).toBeLessThanOrEqual(start + 5);
  }, 30_000); // 200 builds: about a second alone, much longer on a busy machine
});
