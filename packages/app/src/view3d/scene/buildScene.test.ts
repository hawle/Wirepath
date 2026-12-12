import { applyEdit, createMemoryFolder, createProject, wallId, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { buildScene, disposeScene, type SceneBuild } from "./buildScene.ts";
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

/** A 6 m × 4 m box of 200 mm Walls (outer faces 1–4, inner 5–8) with its room, on a Level. */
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
 * Ground floor at 0 (ceiling 2700) and First floor at 3000, each a box; a door (900 × 2100) at
 * 1000 and a window (1200 wide, sill 900, to 2100) at 3000 on the ground floor's south face.
 */
let plan: Plan;
const SOUTH = wallId(["wall-face-1", "wall-face-5"]);
beforeAll(async () => {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, {
    type: "addLevel",
    level: { name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 },
  });
  p = addBox(p, "level-1");
  p = applyEdit(p, {
    type: "addLevel",
    level: { name: "First floor", elevationMm: 3000, ceilingHeightMm: 2500 },
  });
  p = addBox(p, "level-2");
  p = applyEdit(p, { type: "addOpening", wallFaceId: "wall-face-1", openingType: "door-90", offsetMm: 1000 });
  p = applyEdit(p, {
    type: "addOpening",
    wallFaceId: "wall-face-1",
    openingType: "window-120",
    offsetMm: 3000,
  });
  plan = p;
});

const named = (build: SceneBuild, name: string) => build.root.getObjectByName(name);
const worldBox = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
/** The Wall's own mesh (its part also holds the Openings' pick boxes). */
const wallFill = (build: SceneBuild, id: string) =>
  meshesIn(named(build, `wall:${id}`)!).find((m) => tagOf(m)?.kind === "wall")!;

/** Does a horizontal ray across the south Wall (from outside, along +y) at (x, height) hit it? */
function hitsSouthWall(build: SceneBuild, xMm: number, heightMm: number): boolean {
  const wall = named(build, `wall:${SOUTH}`)!;
  const ray = new THREE.Raycaster(
    new THREE.Vector3(xMm / 1000, heightMm / 1000, -1),
    new THREE.Vector3(0, 0, 1),
  );
  return ray.intersectObject(wall, true).some((x) => tagOf(x.object)?.kind === "wall");
}

describe("buildScene", () => {
  it("draws one part per two-face Wall, in its Level's group", () => {
    const build = buildScene(plan, materials);
    for (const wall of plan.walls) {
      const part = named(build, `wall:${wall.id}`);
      expect(part, wall.id).toBeDefined();
      const levelId = plan.wallFaces.find((f) => f.id === wall.faceIds[0])!.levelId;
      expect(part!.parent?.name).toBe(`level:${levelId}`);
    }
  });

  it("extrudes a Wall from its Level's floor to its height, in metres with plan y as z", () => {
    const build = buildScene(plan, materials);
    const ground = worldBox(wallFill(build, SOUTH));
    expect(ground.min.y).toBeCloseTo(0);
    expect(ground.max.y).toBeCloseTo(2.7);
    expect([ground.min.x, ground.max.x, ground.min.z, ground.max.z].map((v) => +v.toFixed(3))).toEqual([
      0, 6, 0, 0.2,
    ]);
    const upper = worldBox(wallFill(build, wallId(["wall-face-9", "wall-face-13"])));
    expect(upper.min.y).toBeCloseTo(3);
    expect(upper.max.y).toBeCloseTo(5.5);
  });

  it("cuts a door from the floor and a window from its sill through the Wall", () => {
    const build = buildScene(plan, materials);
    expect(hitsSouthWall(build, 500, 1000)).toBe(true); // solid Wall beside the door
    expect(hitsSouthWall(build, 1450, 100)).toBe(false); // in the door, near the floor
    expect(hitsSouthWall(build, 1450, 2000)).toBe(false);
    expect(hitsSouthWall(build, 1450, 2400)).toBe(true); // above the door
    expect(hitsSouthWall(build, 3600, 500)).toBe(true); // under the window's sill
    expect(hitsSouthWall(build, 3600, 1500)).toBe(false); // in the window
    expect(hitsSouthWall(build, 3600, 2400)).toBe(true); // above the window
  });

  it("puts glass in a window, never in a door, and names each Opening", () => {
    const build = buildScene(plan, materials);
    const [door, window] = plan.openings;
    expect(named(build, `opening:${door!.id}`)).toBeDefined();
    expect(named(build, `opening:${window!.id}`)).toBeDefined();
    expect(named(build, `glass:${door!.id}`)).toBeUndefined();
    const glass = worldBox(named(build, `glass:${window!.id}`)!);
    expect(glass.min.y).toBeCloseTo(0.9);
    expect(glass.max.y).toBeCloseTo(2.1);
    expect(glass.min.z).toBeCloseTo(0.1); // halfway through the Wall
  });

  it("draws an opaque ground slab 200 mm thick and a see-through slab above the ground", () => {
    const build = buildScene(plan, materials);
    const ground = named(build, "slab:level-1")!;
    const groundBox = worldBox(ground);
    expect(groundBox.min.y).toBeCloseTo(-0.2);
    expect(groundBox.max.y).toBeCloseTo(0);
    const groundMeshes = meshesIn(ground);
    expect(groundMeshes.every((m) => !(m.material as THREE.Material).transparent)).toBe(true);

    const upper = named(build, "slab:level-2")!;
    const upperBox = worldBox(upper);
    expect(upperBox.min.y).toBeCloseTo(2.7); // the ground floor's ceiling
    expect(upperBox.max.y).toBeCloseTo(3);
    const upperMeshes = meshesIn(upper);
    expect(upperMeshes.length).toBeGreaterThan(0);
    for (const m of upperMeshes) {
      const material = m.material as THREE.Material;
      expect(material.transparent).toBe(true);
      expect(material.depthWrite).toBe(false);
    }
  });

  it("draws see-through Walls with edge lines", () => {
    const build = buildScene(plan, materials);
    const part = named(build, `wall:${SOUTH}`)!;
    const fill = meshesIn(part).find((m) => tagOf(m)?.kind === "wall")!;
    expect((fill.material as THREE.Material).transparent).toBe(true);
    expect((fill.material as THREE.Material).depthWrite).toBe(false);
    expect(fill.renderOrder).toBeGreaterThan(0);
    expect(part.children.some((c) => c instanceof THREE.LineSegments)).toBe(true);
  });

  it("puts a plain ground plane under the house and knows the building's bounds", () => {
    const build = buildScene(plan, materials);
    const ground = worldBox(named(build, "ground")!);
    expect(ground.max.y).toBeLessThan(-0.2);
    expect(ground.min.x).toBeLessThan(0);
    expect(ground.max.x).toBeGreaterThan(6);
    expect(build.bounds.min.y).toBeCloseTo(-0.2);
    expect(build.bounds.max.y).toBeGreaterThanOrEqual(5.5); // attic floor and roof stand above the walls
  });

  it("keeps a Level group per Level, for showing Levels up to one", () => {
    const build = buildScene(plan, materials);
    expect([...build.levels.keys()]).toEqual(["level-1", "level-2"]);
  });

  it("draws nothing for a plan without Levels", async () => {
    const empty = (await createProject(createMemoryFolder(), { name: "Empty" })).plan;
    const build = buildScene(empty, materials);
    expect(build.levels.size).toBe(0);
    expect(build.bounds.isEmpty()).toBe(false); // a default box to look at
  });

  it("disposes the geometry it built, never the shared materials", () => {
    const build = buildScene(plan, materials);
    let disposed = 0;
    build.root.traverse((o) => {
      const geometry = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      geometry?.addEventListener("dispose", () => disposed++);
    });
    let materialDisposed = false;
    materials.wallFill.addEventListener("dispose", () => (materialDisposed = true));
    disposeScene(build);
    expect(disposed).toBeGreaterThan(plan.walls.length);
    expect(materialDisposed).toBe(false);
  });
});

function meshesIn(o: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) out.push(c);
  });
  return out;
}
