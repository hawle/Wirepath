import * as THREE from "three";
import type { Materials } from "./materials.ts";

/**
 * Selection and hover look: the accent as an outline plus a tint, drawn over everything. The
 * linked look (the lights a selected switch turns on) is the same in the linked colour.
 */
export interface SelectionMaterials {
  readonly tint: THREE.Material;
  readonly outline: THREE.LineBasicMaterial;
  readonly hoverTint: THREE.Material;
  readonly hoverOutline: THREE.LineBasicMaterial;
  readonly linkedTint: THREE.Material;
  readonly linkedOutline: THREE.LineBasicMaterial;
}

/** Draws after every see-through layer. */
export const SELECTION_ORDER = 10;

function make({ palette }: Materials): SelectionMaterials {
  const tint = (opacity: number, color = palette.accent) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
  const line = (opacity: number, color = palette.accent) =>
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      depthTest: false,
    });
  return {
    tint: tint(0.3),
    outline: line(1),
    hoverTint: tint(0.16),
    hoverOutline: line(0.6),
    linkedTint: tint(0.3, palette.linked),
    linkedOutline: line(1, palette.linked),
  };
}

const byMaterials = new WeakMap<Materials, SelectionMaterials>();

export function selectionMaterialsFor(materials: Materials): SelectionMaterials {
  let m = byMaterials.get(materials);
  if (m === undefined) byMaterials.set(materials, (m = make(materials)));
  return m;
}
