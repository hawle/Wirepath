import * as THREE from "three";
import type { LayerContext } from "../buildScene.ts";
import { edgesOf, prismGeometry } from "../geometry.ts";
import { RENDER_ORDER } from "../materials.ts";
import { tag } from "../tags.ts";

/**
 * Each Level's floor slab, one prism per footprint ring (the rings overlap; that is fine). The
 * ground Level's slab is opaque; slabs above it are see-through with edge lines.
 *
 * Its part is the Level base (`level:<id>/base`): a later slice adds the room floors and Room
 * dividers to the same part.
 */
export function slabLayer({ model, plan, materials, level, part }: LayerContext): void {
  for (const [index, levelModel] of model.levels.entries()) {
    const { slab, levelId } = levelModel;
    const ground = index === 0;
    part(level(levelId), `base:${levelId}`, [plan], (p) => {
      if (slab === null) return;
      const group = tag(new THREE.Group(), { kind: "slab", id: levelId, levelId });
      group.name = `slab:${levelId}`;
      for (const ring of slab.rings) {
        const geometry = prismGeometry(ring, slab.bottomMm, slab.topMm);
        const fill = new THREE.Mesh(geometry, ground ? materials.groundSlab : materials.upperSlab);
        tag(fill, { kind: "slab", id: levelId, levelId });
        if (!ground) fill.renderOrder = RENDER_ORDER.slab;
        group.add(fill);
        if (!ground) group.add(new THREE.LineSegments(edgesOf(geometry), materials.slabEdge));
      }
      p.group.add(group);
      p.boxes.set(levelId, new THREE.Box3().setFromObject(group));
    });
  }
}
