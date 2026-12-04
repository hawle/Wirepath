import type { Plan } from "@wirepath/engine";
import * as THREE from "three";
import type { WarningEntry } from "../../warnings/types.ts";
import type { Materials } from "./materials.ts";
import { SELECTION_ORDER } from "./selectionMaterials.ts";
import { tag } from "./tags.ts";

/** The amber a Warning's objects are marked with in 3D. */
export interface WarningMaterials {
  readonly fill: THREE.Material;
  readonly outline: THREE.LineBasicMaterial;
}

const byMaterials = new WeakMap<Materials, WarningMaterials>();

export function warningMaterialsFor(materials: Materials): WarningMaterials {
  let m = byMaterials.get(materials);
  if (m === undefined) {
    const color = materials.palette.warn;
    m = {
      fill: new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
      }),
      outline: new THREE.LineBasicMaterial({ color, depthWrite: false, depthTest: false }),
    };
    byMaterials.set(materials, m);
  }
  return m;
}

type Boxes = ReadonlyMap<string, THREE.Box3>;

/** The roof's box (a Level's ID in a Warning means its roof): the roof, else the attic floor, else the Level's slab. */
export function roofBox(boxes: Boxes, levelId: string): THREE.Box3 | undefined {
  return boxes.get(`roof:${levelId}`) ?? boxes.get(`attic-floor:${levelId}`) ?? boxes.get(levelId);
}

/**
 * The world box of a Plan object by ID: a drawn object's own box, a Wall face's Wall, a Level's roof.
 * Undefined when the object is not in the scene.
 */
export function boxOfObject(plan: Plan, boxes: Boxes, id: string): THREE.Box3 | undefined {
  if (plan.levels.some((l) => l.id === id)) return roofBox(boxes, id);
  const own = boxes.get(id);
  if (own !== undefined) return own;
  const wall = plan.walls.find((w) => w.faceIds.includes(id));
  return wall === undefined ? undefined : boxes.get(wall.id);
}

/** Markers are named `warning-marker:<ruleId>:<objectId>`. */
export const MARKER_KIND = "warning-marker";

/**
 * An amber outline and tint over the box of each object of each Warning, in a group of their own
 * (outside the building's parts, so a part cache is not affected). Each marker is tagged with its
 * Warning's Level so Show Levels up to … can hide it; a Level's own marker (the roof) is
 * `userData.roof`, hidden with the Roof switch.
 */
export function buildWarningMarkers(
  plan: Plan,
  boxes: Boxes,
  entries: readonly WarningEntry[],
  materials: WarningMaterials,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "warning-markers";
  const levelIds = new Set(plan.levels.map((l) => l.id));
  const seen = new Set<string>();
  for (const { warning, levelId } of entries.filter((e) => e.ui?.marked !== false)) {
    for (const id of warning.objectIds) {
      const name = `${MARKER_KIND}:${warning.ruleId}:${id}`;
      const box = boxOfObject(plan, boxes, id);
      if (box === undefined || box.isEmpty() || seen.has(name)) continue;
      seen.add(name);
      const size = box.getSize(new THREE.Vector3());
      const pad = 0.05;
      const geometry = new THREE.BoxGeometry(size.x + pad, Math.max(size.y, 0.02) + pad, size.z + pad);
      const marker = new THREE.Group();
      marker.name = name;
      marker.position.copy(box.getCenter(new THREE.Vector3()));
      const fill = new THREE.Mesh(geometry, materials.fill);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), materials.outline);
      for (const o of [fill, edges]) {
        o.renderOrder = SELECTION_ORDER - 1;
        o.raycast = () => {}; // a marker never takes a click
        marker.add(o);
      }
      tag(marker, { kind: MARKER_KIND, id, levelId });
      marker.userData.roof = levelIds.has(id);
      group.add(marker);
    }
  }
  return group;
}

/** Hide the markers of hidden Levels, and the roof's when the Roof switch is off. */
export function applyMarkerVisibility(
  markers: THREE.Group,
  levels: ReadonlyMap<string, THREE.Group>,
  roof: boolean,
): void {
  for (const marker of markers.children) {
    const levelId = (marker.userData.tag as { levelId: string | null }).levelId;
    const level = levelId === null ? undefined : levels.get(levelId);
    marker.visible = (level === undefined || level.visible) && (roof || marker.userData.roof !== true);
  }
}

export function disposeWarningMarkers(group: THREE.Group): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
  });
}
