import type { DrillPoint, Plan } from "@wirepath/engine";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { circuitColors } from "../../../circuits/colors.ts";
import type { LayerContext } from "../buildScene.ts";
import { M, V } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { routeRuns, type RouteRun } from "../routeRuns.ts";
import { tag } from "../tags.ts";

/*
 * Routes and Room junction boxes in 3D (PRD #172 stories 34 and 36, "Mesh layer"), drawn like the
 * prototype (`prototypeWiring/Routes3D.tsx`): each cable a thin rod in its Circuit's colour, side
 * by side where cables share a run; attic runs solid, wall-zone runs, Drops and Device stubs
 * dashed; Drill points as rings; Room junction boxes as amber cubes, 20 cm (larger than life).
 *
 * Parts, reused like the rest of the scene:
 *   `part-route:<cable>:<level>`  one cable's runs on a Level (its key is the runs' signature and
 *                                 colour, so a re-route rebuilds only the cables whose runs moved);
 *   `part-drill:<id>`             one Drill point (from the last routing result, never saved);
 *   `part-crossing:<id>`          one Crossing's amber bands (from the last routing result);
 *   `part-box:<id>`               one Room junction box (shown whether Routes is on or off).
 *
 * Picking (#186): each cable mesh is tagged `cable` with the cable id, and its
 * `userData.runs` lists the runs drawn in it (segment id, ends, and the triangle range of the
 * merged geometry), so a ray hit's `faceIndex` names the run. Drill points are tagged `drill` and
 * boxes `box`. None of them are in the build's pickables yet.
 */

/** Rod radius and the distance between two cables side by side (mm). */
const ROD_RADIUS_MM = 16;
const LANE_MM = 42;
/** Dashes of the non-attic runs (mm). */
const DASH_MM = 150;
const GAP_MM = 100;
const ROD_SIDES = 4;
/** A Room junction box's cube (mm), larger than life so it is easy to find. */
export const BOX_MM = 200;
const RING_RADIUS_MM = 60;
const RING_TUBE_MM = 12;
/** A Crossing's band: across the cables, just under them (mm). */
const CROSSING_WIDTH_MM = 240;
const CROSSING_THICK_MM = 20;
const CROSSING_BELOW_MM = 30;
const CROSSING_COLOR = "#f5a524";

export const BOX_COLOR = "#e8a33a";
/** A user-placed box's outline is dark; a proposed one's a darker amber. */
export const USER_BOX_OUTLINE = "#0f172a";
export const PROPOSED_BOX_OUTLINE = "#7c4a03";

/** Part ids of the Routes layer's runs and Drill points (hidden by the Routes toggle). */
export const isRoutePart = (partId: string): boolean =>
  partId.startsWith("part-route:") || partId.startsWith("part-drill:") || partId.startsWith("part-crossing:");

const cache = new WeakMap<Materials, Map<string, THREE.Material>>();

/** One shared material per colour (and kind), made once per palette. */
function shared(materials: Materials, key: string, make: () => THREE.Material): THREE.Material {
  let byKey = cache.get(materials);
  if (byKey === undefined) cache.set(materials, (byKey = new Map()));
  let material = byKey.get(key);
  if (material === undefined) byKey.set(key, (material = make()));
  return material;
}

const basic = (materials: Materials, color: string) =>
  shared(materials, `fill:${color}`, () => new THREE.MeshBasicMaterial({ color }));
const edge = (materials: Materials, color: string) =>
  shared(materials, `edge:${color}`, () => new THREE.LineBasicMaterial({ color }));

const UP = new THREE.Vector3(0, 1, 0);

/** A rod from a to b (three.js space), a little longer so the rods of a bend meet. */
function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const length = a.distanceTo(b);
  const geometry = new THREE.CylinderGeometry(radius, radius, length + radius * 1.6, ROD_SIDES, 1, true);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  geometry.translate(mid.x, mid.y, mid.z);
  return geometry;
}

/** The sideways offset of a run's lane (mm, plan x / y): across it on the plan, along x for an upright one. */
function laneOffset(run: RouteRun): { x: number; y: number } {
  const off = (run.slot - (run.count - 1) / 2) * LANE_MM;
  const dx = run.b.x - run.a.x;
  const dy = run.b.y - run.a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: off, y: 0 };
  return { x: (-dy / length) * off, y: (dx / length) * off };
}

/** The rods of one run: one for a solid run, one per dash for a dashed one. */
function runRods(run: RouteRun): THREE.BufferGeometry[] {
  const o = laneOffset(run);
  const a = V(run.a.x + o.x, run.a.y + o.y, run.a.z);
  const b = V(run.b.x + o.x, run.b.y + o.y, run.b.z);
  const r = M(ROD_RADIUS_MM);
  if (run.kind === "attic") return [rod(a, b, r)];
  const length = a.distanceTo(b);
  const out: THREE.BufferGeometry[] = [];
  const step = M(DASH_MM + GAP_MM);
  for (let start = 0; start < length; start += step) {
    const end = Math.min(length, start + M(DASH_MM));
    out.push(rod(a.clone().lerp(b, start / length), a.clone().lerp(b, end / length), r));
  }
  return out;
}

/** What a cable mesh's `userData.runs` holds, one entry per run drawn in it. */
export interface DrawnRun {
  readonly segmentId: string;
  readonly kind: RouteRun["kind"];
  readonly a: RouteRun["a"];
  readonly b: RouteRun["b"];
  /** The run's triangles in the mesh's geometry: [first, end). */
  readonly triangles: readonly [number, number];
}

/** One mesh of merged rods for a cable's runs on a Level (one draw call per cable). */
function cableMesh(runs: readonly RouteRun[], material: THREE.Material, levelId: string, name: string) {
  const geometries: THREE.BufferGeometry[] = [];
  const drawn: DrawnRun[] = [];
  let triangle = 0;
  for (const run of runs) {
    const rods = runRods(run);
    const count = rods.reduce((n, g) => n + (g.index?.count ?? 0) / 3, 0);
    drawn.push({
      segmentId: run.segmentId,
      kind: run.kind,
      a: run.a,
      b: run.b,
      triangles: [triangle, triangle + count],
    });
    triangle += count;
    geometries.push(...rods);
  }
  const geometry = mergeGeometries(geometries)!;
  for (const g of geometries) g.dispose();
  const mesh = tag(new THREE.Mesh(geometry, material), { kind: "cable", id: runs[0]!.cableId, levelId });
  mesh.name = name;
  mesh.userData.runs = drawn;
  mesh.userData.circuitId = runs[0]!.circuitId;
  return mesh;
}

/** The routed cables, one part per cable and Level. */
export function routeLayer({ plan, materials, level, part }: LayerContext): void {
  const colors = circuitColors(plan);
  for (const cable of routeRuns(plan)) {
    const color = colors.get(cable.circuitId) ?? "#888888";
    part(
      level(cable.levelId),
      `part-route:${cable.cableId}:${cable.levelId}`,
      [color, cable.signature],
      (p) => {
        const name = `cable:${cable.cableId}:${cable.levelId}`;
        p.group.add(cableMesh(cable.runs, basic(materials, color), cable.levelId, name));
      },
    );
  }
}

/** The Level a Drill point is drawn with: the ceiling's Level, or the one its height is in. */
function drillLevel(plan: Plan, drill: DrillPoint): string | undefined {
  if (drill.kind === "ceiling") return drill.surfaceId;
  let id: string | undefined;
  for (const l of [...plan.levels].sort((p, q) => p.elevationMm - q.elevationMm))
    if (id === undefined || l.elevationMm <= drill.position.z) id = l.id;
  return id;
}

/** The turn about the vertical that puts a wall Drill point's ring flat on its Wall. */
function wallTurn(plan: Plan, wallId: string): number {
  const wall = plan.walls.find((w) => w.id === wallId);
  const face = plan.wallFaces.find((f) => f.id === wall?.faceIds[0]);
  if (face === undefined) return 0;
  // The torus lies in its x-y plane: turn its x axis onto the Wall's direction (plan y is three z).
  return -Math.atan2(face.b.y - face.a.y, face.b.x - face.a.x);
}

/** The last routing result's Drill points, as rings (horizontal in a ceiling, upright in a Wall). */
export function drillLayer({ plan, model, materials, level, part, routing }: LayerContext): void {
  for (const drill of routing?.drillPoints ?? []) {
    const levelId = drillLevel(plan, drill);
    if (levelId === undefined || !model.levels.some((l) => l.levelId === levelId)) continue;
    const turn = drill.kind === "wall" ? wallTurn(plan, drill.surfaceId) : 0;
    part(level(levelId), `part-drill:${drill.id}`, [drill.cableIds.join(","), turn], (p) => {
      const geometry = new THREE.TorusGeometry(M(RING_RADIUS_MM), M(RING_TUBE_MM), 4, 12);
      const ring = tag(
        new THREE.Mesh(geometry, basic(materials, `#${materials.palette.wall.getHexString()}`)),
        {
          kind: "drill",
          id: drill.id,
          levelId,
          cableIds: drill.cableIds,
        },
      );
      ring.name = `drill:${drill.id}`;
      const at = drill.position;
      ring.position.copy(V(at.x, at.y, at.z));
      if (drill.kind === "ceiling") ring.rotation.x = Math.PI / 2;
      else ring.rotation.y = turn;
      p.group.add(ring);
    });
  }
}

/**
 * The last routing result's Crossings (where routes pass an Avoid area), as see-through amber
 * bands under the cables, one per piece of route inside the area. The "Crossing · N" label stays
 * 2D-only for now.
 */
export function crossingLayer({ plan, materials, level, part, routing }: LayerContext): void {
  const levels = [...plan.levels].sort((p, q) => p.elevationMm - q.elevationMm);
  for (const crossing of routing?.crossings ?? []) {
    const first = crossing.pieces[0];
    if (first === undefined) continue;
    let levelId = levels[0]?.id;
    for (const l of levels) if (l.elevationMm <= first[0].z) levelId = l.id;
    if (levelId === undefined) continue;
    part(level(levelId), `part-crossing:${crossing.id}`, [JSON.stringify(crossing)], (p) => {
      crossing.pieces.forEach(([a, b], i) => {
        const from = V(a.x, a.y, a.z - CROSSING_BELOW_MM);
        const to = V(b.x, b.y, b.z - CROSSING_BELOW_MM);
        const length = from.distanceTo(to);
        if (length === 0) return;
        const band = tag(
          new THREE.Mesh(
            new THREE.BoxGeometry(length, M(CROSSING_THICK_MM), M(CROSSING_WIDTH_MM)),
            shared(
              materials,
              "crossing",
              () =>
                new THREE.MeshBasicMaterial({
                  color: CROSSING_COLOR,
                  transparent: true,
                  opacity: 0.55,
                  depthWrite: false,
                }),
            ),
          ),
          { kind: "crossing", id: crossing.id, levelId, cableIds: crossing.cableIds },
        );
        band.name = `crossing:${crossing.id}:${i}`;
        band.position.copy(from.clone().add(to).multiplyScalar(0.5));
        band.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
        p.group.add(band);
      });
    });
  }
}

/** Room junction boxes as amber cubes, a dark outline on a box the user placed (`box-<n>`). */
export function boxLayer({ plan, model, materials, level, part }: LayerContext): void {
  const spaceLevel = new Map(plan.spaces.map((s) => [s.id, s.levelId]));
  for (const box of plan.boxes) {
    const levelId = spaceLevel.get(box.spaceId);
    if (levelId === undefined || !model.levels.some((l) => l.levelId === levelId)) continue;
    const user = /^box-[1-9]\d*$/.test(box.id);
    const { x, y, z } = box.position;
    part(level(levelId), `part-box:${box.id}`, [x, y, z, user, box.spaceId], (p) => {
      const size = M(BOX_MM);
      const geometry = new THREE.BoxGeometry(size, size, size);
      const cube = tag(new THREE.Mesh(geometry, basic(materials, BOX_COLOR)), {
        kind: "box",
        id: box.id,
        levelId,
      });
      cube.name = `box:${box.id}`;
      cube.position.copy(V(x, y, z));
      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        edge(materials, user ? USER_BOX_OUTLINE : PROPOSED_BOX_OUTLINE),
      );
      outline.name = `box-outline:${box.id}`;
      cube.add(outline);
      p.group.add(cube);
      cube.updateMatrixWorld(true);
      p.boxes.set(box.id, new THREE.Box3().setFromObject(cube));
    });
  }
}
