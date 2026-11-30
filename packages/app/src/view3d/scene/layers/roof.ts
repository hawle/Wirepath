import type { RoofModel, RoofShellWall, RoofSurface } from "@wirepath/engine";
import * as THREE from "three";
import type { LayerContext, PartContents } from "../buildScene.ts";
import { edgesOf, M, prismGeometry } from "../geometry.ts";
import { ROOF_ORDER, roofMaterialsFor, type RoofMaterials } from "../roofMaterials.ts";
import { tag } from "../tags.ts";

/** Attic areas are thin plates on the cable plane. */
const AREA_THICKNESS_MM = 10;

/**
 * The top Level's attic and roof, in that Level's group (hiding the Level hides them). Three parts,
 * so the Roof switch can hide the roof alone: `attic-floor` (see-through slab up to the cable
 * plane), `roof` (surface and shell, faint fill with edge lines) and `attic-areas` (tinted plates
 * on the cable plane). The roof and attic floor's key is the `RoofModel`, which the engine keeps
 * while the top Level's shape is unchanged; the Attic areas' is the Plan's Attic areas and the
 * cable plane. During a drag the roof and attic floor are held (see `sceneUpdater.ts`).
 */
export function roofLayer({ plan, model, materials, level, part }: LayerContext): void {
  const roof = model.roof;
  if (roof === null) return;
  const parent = level(roof.levelId);
  const m = roofMaterialsFor(materials);
  part(parent, "attic-floor", [roof], (p) => buildAtticFloor(roof, m, p));
  part(parent, "roof", [roof], (p) => buildRoof(roof, m, p));
  // The Attic areas' shapes are the Plan's areas at the cable plane: a Wall edit leaves them.
  part(parent, "attic-areas", [plan.atticAreas, roof.levelId, roof.cablePlaneMm], (p) =>
    buildAreas(roof, m, p),
  );
}

function buildAtticFloor(roof: RoofModel, m: RoofMaterials, p: PartContents): void {
  const slab = roof.atticFloor;
  if (slab === null) return;
  const group = tag(new THREE.Group(), { kind: "attic-floor", id: roof.levelId, levelId: roof.levelId });
  group.name = `attic-floor:${roof.levelId}`;
  for (const ring of slab.rings) {
    const geometry = prismGeometry(ring, slab.bottomMm, slab.topMm);
    const fill = new THREE.Mesh(geometry, m.atticFloor);
    fill.renderOrder = ROOF_ORDER.atticFloor;
    group.add(fill, new THREE.LineSegments(edgesOf(geometry), m.atticFloorEdge));
  }
  p.group.add(group);
  p.boxes.set(`attic-floor:${roof.levelId}`, new THREE.Box3().setFromObject(group));
}

function buildRoof(roof: RoofModel, m: RoofMaterials, p: PartContents): void {
  if (roof.surface === null) return;
  const group = tag(new THREE.Group(), { kind: "roof", id: roof.levelId, levelId: roof.levelId });
  group.name = `roof:${roof.levelId}`;
  const geometries = [surfaceGeometry(roof.surface), ...roof.shell.map(shellGeometry)];
  for (const geometry of geometries) {
    if (geometry === null) continue;
    const fill = new THREE.Mesh(geometry, m.roofFill);
    fill.renderOrder = ROOF_ORDER.roof;
    const edges = new THREE.LineSegments(edgesOf(geometry), m.roofEdge);
    edges.renderOrder = ROOF_ORDER.roof;
    group.add(fill, edges);
  }
  p.group.add(group);
  p.boxes.set(`roof:${roof.levelId}`, new THREE.Box3().setFromObject(group));
}

/** The grid as triangles, only the cells that lie inside the building. */
function surfaceGeometry(s: RoofSurface): THREE.BufferGeometry | null {
  const stride = s.columns + 1;
  const positions = new Float32Array(stride * (s.rows + 1) * 3);
  for (let j = 0; j <= s.rows; j++)
    for (let i = 0; i <= s.columns; i++) {
      const k = (j * stride + i) * 3;
      positions[k] = M(s.originX + i * s.cellXMm);
      positions[k + 1] = M(s.heightsMm[j * stride + i]!);
      positions[k + 2] = M(s.originY + j * s.cellYMm);
    }
  const index: number[] = [];
  for (let j = 0; j < s.rows; j++)
    for (let i = 0; i < s.columns; i++) {
      if (s.inside[j * s.columns + i] !== 1) continue;
      const a = j * stride + i;
      index.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  if (index.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

/** A knee wall or gable infill: a strip from the cable plane up to its roof line. */
function shellGeometry(wall: RoofShellWall): THREE.BufferGeometry | null {
  const points = wall.profile;
  if (points.length < 2) return null;
  const positions: number[] = [];
  for (const q of points)
    positions.push(M(q.x), M(wall.bottomMm), M(q.y), M(q.x), M(Math.max(q.topMm, wall.bottomMm)), M(q.y));
  const index: number[] = [];
  for (let k = 0; k + 1 < points.length; k++) {
    const a = k * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

function buildAreas(roof: RoofModel, m: RoofMaterials, p: PartContents): void {
  for (const area of roof.atticAreas) {
    if (area.polygon.length < 3) continue;
    const geometry = prismGeometry(area.polygon, area.heightMm, area.heightMm + AREA_THICKNESS_MM);
    const mesh = tag(new THREE.Mesh(geometry, m.area[area.kind]), {
      kind: "attic-area",
      id: area.atticAreaId,
      levelId: roof.levelId,
    });
    mesh.name = `attic-area:${area.atticAreaId}`;
    mesh.renderOrder = ROOF_ORDER.atticArea;
    p.group.add(mesh);
    p.pickables.push(mesh);
    p.boxes.set(area.atticAreaId, new THREE.Box3().setFromObject(mesh));
  }
}
