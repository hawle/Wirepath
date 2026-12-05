import type * as THREE from "three";

/**
 * What a scene object stands for, on `object.userData.tag`. Picking (#138), Warning markers and
 * the test hook read it. `id` is the Plan object's ID (the Level's ID for a slab).
 */
export type TagKind =
  "wall" | "opening" | "glass" | "slab" | "ground" | "cable" | "drill" | "crossing" | "box";

export interface Tag {
  readonly kind: TagKind | (string & {});
  readonly id: string;
  readonly levelId: string | null;
  /** The cables through it (a Drill point or a Crossing). */
  readonly cableIds?: readonly string[];
}

export function tag<T extends THREE.Object3D>(object: T, value: Tag): T {
  object.userData.tag = value;
  return object;
}

export const tagOf = (object: THREE.Object3D): Tag | undefined => object.userData.tag as Tag | undefined;
