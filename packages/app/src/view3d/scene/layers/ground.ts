import * as THREE from "three";
import type { LayerContext } from "../buildScene.ts";
import { M } from "../geometry.ts";
import { tag } from "../tags.ts";

/** The ground plane sits this far under the lowest slab, so the two never fight over pixels. */
const BELOW_MM = 5;

/**
 * A plain ground plane under the house, three times the building's size. Runs last: it sizes
 * itself to every box before it. It is not selectable and adds no box.
 */
export function groundLayer({ boxes, root, materials, part }: LayerContext): void {
  const bounds = new THREE.Box3();
  for (const box of boxes.values()) bounds.union(box);
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 0, 5));
  const size = bounds.getSize(new THREE.Vector3());
  const centre = bounds.getCenter(new THREE.Vector3());
  // Whole metres, so that small edits keep the same key and the same plane.
  const span = Math.round(Math.max(size.x, size.z) * 3 + 20);
  const x = Math.round(centre.x);
  const z = Math.round(centre.z);
  const y = Math.min(0, bounds.min.y) - M(BELOW_MM);
  part(root, "ground", [span, x, y, z], (p) => {
    const plane = new THREE.PlaneGeometry(span, span);
    plane.rotateX(-Math.PI / 2);
    plane.translate(x, y, z);
    const mesh = tag(new THREE.Mesh(plane, materials.ground), {
      kind: "ground",
      id: "ground",
      levelId: null,
    });
    mesh.name = "ground-plane";
    p.group.add(mesh);
  });
}
