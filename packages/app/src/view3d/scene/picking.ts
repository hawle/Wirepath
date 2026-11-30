import * as THREE from "three";
import type { SelectionItem } from "../../session/selection.ts";
import { tagOf } from "./tags.ts";

/*
 * Picking: what a click or a right-click at a point of the 3D view hits. Rank first (the smaller
 * object wins), then the nearest. Slabs, the roof and the ground are not pickable, so they are
 * never in the list.
 */

/** The scene tags a click can select, best rank first. */
export const PICK_KINDS = ["device", "opening", "divider", "attic-area", "wall", "room"] as const;
export type PickKind = (typeof PICK_KINDS)[number];

/** Devices > Openings > dividers and attic areas > Walls > rooms (lower wins). */
export const PICK_RANK: Readonly<Record<PickKind, number>> = {
  device: 0,
  opening: 1,
  divider: 2,
  "attic-area": 2,
  wall: 3,
  room: 4,
};

export interface Pick {
  readonly kind: PickKind;
  readonly id: string;
  readonly levelId: string | null;
  readonly rank: number;
  /** From the ray's origin, in metres. */
  readonly distance: number;
}

const isPickKind = (kind: string): kind is PickKind => kind in PICK_RANK;

/** The selection item for a pick: a room floor is a `space`. */
export const selectionItemOf = (pick: Pick): SelectionItem => ({
  kind: pick.kind === "room" ? "space" : pick.kind,
  id: pick.id,
});

/** The scene tag kind of what a selection item is drawn as, or null for kinds 3D does not draw (Wall faces). */
export function pickKindOfItem(item: SelectionItem): PickKind | null {
  if (item.kind === "space") return "room";
  return isPickKind(item.kind) ? item.kind : null;
}

/** Whether an object and every group above it is shown (Show Levels up to … hides whole Levels). */
export function shownInTree(object: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = object; p !== null; p = p.parent) if (!p.visible) return false;
  return true;
}

/**
 * Everything the ray hits among the shown pickables, one entry per object (its nearest hit), in
 * rank order and the nearest first within a rank.
 */
export function pickList(pickables: readonly THREE.Object3D[], raycaster: THREE.Raycaster): Pick[] {
  const nearest = new Map<string, Pick>();
  for (const object of pickables) {
    const tag = tagOf(object);
    if (tag === undefined || !isPickKind(tag.kind) || !shownInTree(object)) continue;
    const hit = raycaster.intersectObject(object, false)[0];
    if (hit === undefined) continue;
    const key = `${tag.kind}:${tag.id}`;
    const known = nearest.get(key);
    if (known !== undefined && known.distance <= hit.distance) continue;
    nearest.set(key, {
      kind: tag.kind,
      id: tag.id,
      levelId: tag.levelId,
      rank: PICK_RANK[tag.kind],
      distance: hit.distance,
    });
  }
  return [...nearest.values()].sort((a, b) => a.rank - b.rank || a.distance - b.distance);
}

/** A ray through a point of the view: `x` and `y` in client pixels, `rect` the canvas's box. */
export function rayAt(
  camera: THREE.Camera,
  rect: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
): THREE.Raycaster {
  camera.updateMatrixWorld();
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(
    new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1),
    camera,
  );
  return raycaster;
}
