import * as THREE from "three";
import { fillMaterial, lineMaterial, type Materials } from "./materials.ts";

/** Draw order of the attic and roof layers: above the glass (see `RENDER_ORDER`). */
export const ROOF_ORDER = { atticFloor: 4, atticArea: 5, roof: 6 } as const;

/** The attic and roof materials, made once per palette (kept apart from `Materials`). */
export interface RoofMaterials {
  readonly roofFill: THREE.Material;
  readonly roofEdge: THREE.LineBasicMaterial;
  readonly atticFloor: THREE.Material;
  readonly atticFloorEdge: THREE.LineBasicMaterial;
  readonly area: Record<"trunk" | "avoid" | "keep-out", THREE.Material>;
}

const byMaterials = new WeakMap<Materials, RoofMaterials>();

export function roofMaterialsFor(materials: Materials): RoofMaterials {
  let made = byMaterials.get(materials);
  if (made === undefined) {
    const p = materials.palette;
    made = {
      roofFill: fillMaterial(p.accent, 0.1),
      roofEdge: lineMaterial(p.accent, 0.6),
      atticFloor: fillMaterial(p.ceiling, 0.16),
      atticFloorEdge: lineMaterial(p.wall, 0.3),
      area: {
        trunk: fillMaterial(p.trunk, 0.45),
        avoid: fillMaterial(p.avoid, 0.45),
        "keep-out": fillMaterial(p.keepout, 0.5),
      },
    };
    byMaterials.set(materials, made);
  }
  return made;
}
