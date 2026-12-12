import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { buildScene } from "./buildScene.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";
import { applyVisibility } from "./visibility.ts";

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
  return next;
}

let plan: Plan;
beforeAll(async () => {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, { type: "addLevel", level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 } });
  p = addBox(p, "level-1");
  p = applyEdit(p, { type: "addLevel", level: { name: "First", elevationMm: 3000, ceilingHeightMm: 2500 } });
  p = addBox(p, "level-2");
  // A flat roof: every outer face is a knee wall up to the lid.
  p = applyEdit(p, { type: "setRoof", levelId: "level-2", changes: { kind: "flat" } });
  p = applyEdit(p, {
    type: "addAtticArea",
    levelId: "level-2",
    kind: "trunk",
    polygon: [P(1000, 1000), P(3000, 1000), P(3000, 2000), P(1000, 2000)],
  });
  plan = p;
});

const shown = (o: THREE.Object3D | undefined) => {
  for (let p = o ?? null; p !== null; p = p.parent) if (!p.visible) return false;
  return o !== undefined;
};
const named = (b: ReturnType<typeof buildScene>, name: string) => b.root.getObjectByName(name);

describe("roof layer", () => {
  it("draws the attic floor, roof and attic areas in the top Level's group", () => {
    const build = buildScene(plan, materials);
    const top = build.levels.get("level-2")!;
    for (const id of ["attic-floor", "roof", "attic-areas"])
      expect(build.parts.get(id)!.group.parent).toBe(top);
    const floor = new THREE.Box3().setFromObject(named(build, "attic-floor:level-2")!);
    expect(floor.min.y).toBeCloseTo(5.5); // top ceiling: 3000 + 2500
    const roof = new THREE.Box3().setFromObject(named(build, "roof:level-2")!);
    expect(roof.min.y).toBeGreaterThanOrEqual(floor.max.y - 1e-6);
    expect(named(build, "attic-area:attic-area-1")).toBeDefined();
  });

  it("hides a Level and everything above it, and the roof with the top Level", () => {
    const build = buildScene(plan, materials);
    applyVisibility(build, { upTo: "level-1", roof: true });
    expect(shown(named(build, "wall:" + plan.walls[0]!.id))).toBe(true);
    expect(shown(named(build, "slab:level-2"))).toBe(false);
    expect(shown(named(build, "roof:level-2"))).toBe(false);
    expect(shown(named(build, "attic-area:attic-area-1"))).toBe(false);
    applyVisibility(build, { upTo: null, roof: true });
    expect(shown(named(build, "roof:level-2"))).toBe(true);
    expect(shown(named(build, "slab:level-2"))).toBe(true);
  });

  it("treats a Level that is gone as All", () => {
    const build = buildScene(plan, materials);
    applyVisibility(build, { upTo: "level-9", roof: true });
    expect(shown(named(build, "slab:level-2"))).toBe(true);
  });

  it("the Attic areas switch hides the area plates and nothing else, and they cannot be picked", () => {
    const build = buildScene(plan, materials);
    applyVisibility(build, { upTo: null, roof: true, atticAreas: false });
    expect(shown(named(build, "attic-area:attic-area-1"))).toBe(false);
    expect(shown(named(build, "roof:level-2"))).toBe(true);
    expect(shown(named(build, "attic-floor:level-2"))).toBe(true);
    applyVisibility(build, { upTo: null, roof: true, atticAreas: true });
    expect(shown(named(build, "attic-area:attic-area-1"))).toBe(true);
  });

  it("the Roof switch hides only the roof", () => {
    const build = buildScene(plan, materials);
    applyVisibility(build, { upTo: null, roof: false });
    expect(shown(named(build, "roof:level-2"))).toBe(false);
    expect(shown(named(build, "attic-area:attic-area-1"))).toBe(true);
    expect(shown(named(build, "attic-floor:level-2"))).toBe(true);
    expect(shown(named(build, "slab:level-2"))).toBe(true);
  });
});
