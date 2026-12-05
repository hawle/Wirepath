import { buildingModel, type BuildingModel, type Plan, type RoutingResult } from "@wirepath/engine";
import * as THREE from "three";
import { deviceLayer } from "./layers/devices.ts";
import { groundLayer } from "./layers/ground.ts";
import { roofLayer } from "./layers/roof.ts";
import { boxLayer, crossingLayer, drillLayer, routeLayer } from "./layers/routes.ts";
import { slabLayer } from "./layers/slabs.ts";
import { wallLayer } from "./layers/walls.ts";
import type { Materials } from "./materials.ts";

/*
 * The mesh layer: turns the engine's `buildingModel` shapes (and, in later slices, devices, rooms,
 * the roof and attic areas) into three.js objects. Pure three.js, no React: the 3D panel puts the
 * result in its scene, tests read it directly.
 *
 * The scene is built in **parts**, one group per thing that can change on its own (a Level's base,
 * a Wall with its Openings, a device, the roof, …). Each layer adds its parts through
 * `LayerContext.part`; a part names the Plan objects it reads in its `key`. Given the previous
 * build, a part whose key holds the same objects as last time is taken over as it is (its group,
 * pickables and boxes) instead of being built again, and the parts that were not taken over have
 * their geometry disposed. This keeps the 3D view near 60 fps while a drag previews every frame.
 */

/** One piece of the scene: its objects, and where its selectable objects are. */
export interface Part {
  readonly id: string;
  /** The Plan objects the part reads: the same objects again mean the same part. */
  readonly key: readonly unknown[];
  readonly group: THREE.Group;
  /** Objects a click can hit (each tagged, see `tags.ts`). */
  readonly pickables: THREE.Object3D[];
  /** World boxes by Plan object ID, for framing and markers. */
  readonly boxes: Map<string, THREE.Box3>;
}

/** What a part's builder fills in. */
export type PartContents = Omit<Part, "id" | "key">;

/** What the 3D Routes layer reads from the last routing result (derived, never saved). */
export type RouteMarks = Pick<RoutingResult, "drillPoints" | "crossings">;

export interface LayerContext {
  readonly plan: Plan;
  readonly model: BuildingModel;
  readonly materials: Materials;
  /** The last routing result's Drill points and Crossings, or null before the first result. */
  readonly routing: RouteMarks | null;
  /** The group of a Level (hidden as a whole by Show Levels up to …). */
  level(levelId: string): THREE.Group;
  /**
   * Make a part and add it to `parent`, or take over the previous build's part of the same `id`
   * when its key holds the same objects (compared one by one, with `===`).
   */
  part(parent: THREE.Group, id: string, key: readonly unknown[], make: (part: PartContents) => void): Part;
  /** Every box added so far (a layer that sizes itself to the building runs last). */
  readonly boxes: ReadonlyMap<string, THREE.Box3>;
  readonly root: THREE.Group;
}

/** A layer adds its parts to the scene. Layers run in order. */
export type SceneLayer = (context: LayerContext) => void;

/**
 * The layers, in order. Later slices add theirs (devices and rooms, roof and attic areas) before
 * the ground, which sizes itself to everything before it.
 */
export const SCENE_LAYERS: readonly SceneLayer[] = [
  slabLayer,
  wallLayer,
  deviceLayer,
  routeLayer,
  drillLayer,
  crossingLayer,
  boxLayer,
  roofLayer,
  groundLayer,
];

export interface SceneBuild {
  readonly root: THREE.Group;
  /** One group per Level, lowest first (`level:<id>`). */
  readonly levels: ReadonlyMap<string, THREE.Group>;
  readonly parts: ReadonlyMap<string, Part>;
  readonly pickables: readonly THREE.Object3D[];
  readonly boxes: ReadonlyMap<string, THREE.Box3>;
  /** The building's box (or a default box when there is nothing to draw), for the camera. */
  readonly bounds: THREE.Box3;
  /** The IDs of the parts built for this build (the others were taken over from the previous one). */
  readonly rebuilt: readonly string[];
}

/** A box to look at when there is nothing drawn. */
const EMPTY_BOUNDS = new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 3, 5));

export interface BuildOptions {
  readonly layers?: readonly SceneLayer[];
  /**
   * The build on screen. Its parts with unchanged keys move into the new build; the rest are
   * disposed, so the previous build must not be drawn or disposed after this.
   */
  readonly previous?: SceneBuild | null;
  /** Part IDs to take over from `previous` even though their key changed (the roof during a drag). */
  readonly hold?: ReadonlySet<string>;
  /** The last routing result: its Drill points are drawn as rings, its Crossings as bands. */
  readonly routing?: RouteMarks | null;
}

export function buildScene(plan: Plan, materials: Materials, options: BuildOptions = {}): SceneBuild {
  const { layers = SCENE_LAYERS, previous = null, hold, routing = null } = options;
  const model = buildingModel(plan);
  const root = new THREE.Group();
  root.name = "building";
  const levels = new Map<string, THREE.Group>();
  for (const level of model.levels) {
    const group = new THREE.Group();
    group.name = `level:${level.levelId}`;
    levels.set(level.levelId, group);
    root.add(group);
  }
  const parts = new Map<string, Part>();
  const rebuilt: string[] = [];
  const pickables: THREE.Object3D[] = [];
  const boxes = new Map<string, THREE.Box3>();

  const context: LayerContext = {
    plan,
    model,
    materials,
    routing,
    root,
    boxes,
    level(levelId) {
      const group = levels.get(levelId);
      if (group === undefined) throw new Error(`No Level ${levelId} in the building model`);
      return group;
    },
    part(parent, id, key, make) {
      const old = previous?.parts.get(id);
      let part: Part;
      if (old !== undefined && (hold?.has(id) === true || sameKey(old.key, key))) part = old;
      else {
        const group = new THREE.Group();
        group.name = id;
        const contents: PartContents = { group, pickables: [], boxes: new Map() };
        make(contents);
        part = { id, key, ...contents };
        rebuilt.push(id);
      }
      parent.add(part.group);
      parts.set(id, part);
      pickables.push(...part.pickables);
      for (const [objectId, box] of part.boxes) boxes.set(objectId, box);
      return part;
    },
  };
  for (const layer of layers) layer(context);
  if (previous !== null)
    for (const old of previous.parts.values()) if (parts.get(old.id) !== old) disposeGroup(old.group);

  const bounds = buildingBounds(boxes);
  return { root, levels, parts, pickables, boxes, bounds, rebuilt };
}

/** The union of every object's box (the ground plane has none). */
function buildingBounds(boxes: ReadonlyMap<string, THREE.Box3>): THREE.Box3 {
  const bounds = new THREE.Box3();
  for (const box of boxes.values()) bounds.union(box);
  return bounds.isEmpty() ? EMPTY_BOUNDS.clone() : bounds;
}

/** Free the GPU buffers of a build's geometry. Materials are shared per palette and stay. */
export function disposeScene(build: Pick<SceneBuild, "root">): void {
  disposeGroup(build.root);
}

const sameKey = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => ((o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.dispose());
}
