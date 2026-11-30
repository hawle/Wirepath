import * as THREE from "three";
import type { SelectionItem } from "../../session/selection.ts";
import type { SceneBuild } from "./buildScene.ts";
import { pickKindOfItem } from "./picking.ts";
import { SELECTION_ORDER, type SelectionMaterials } from "./selectionMaterials.ts";
import { tagOf } from "./tags.ts";

/**
 * Highlights for some selection items: over each of their objects, a tint and an outline in the
 * accent. They sit in a group of their own, outside the building's parts, so a rebuild of a part
 * never has to know about them. Call `disposeHighlight` when the group is replaced.
 */
export function buildHighlight(
  build: Pick<SceneBuild, "pickables">,
  items: readonly SelectionItem[],
  materials: SelectionMaterials,
  look: "selection" | "hover" = "selection",
): THREE.Group {
  const group = new THREE.Group();
  group.name = look === "selection" ? "selection-highlight" : "hover-highlight";
  const wanted = new Set<string>();
  for (const item of items) {
    const kind = pickKindOfItem(item);
    if (kind !== null) wanted.add(`${kind}:${item.id}`);
  }
  if (wanted.size === 0) return group;
  const tint = look === "selection" ? materials.tint : materials.hoverTint;
  const outline = look === "selection" ? materials.outline : materials.hoverOutline;
  for (const object of build.pickables) {
    const t = tagOf(object);
    if (t === undefined || !wanted.has(`${t.kind}:${t.id}`) || !(object instanceof THREE.Mesh)) continue;
    object.updateWorldMatrix(true, false);
    const geometry = object.geometry as THREE.BufferGeometry;
    const fill = new THREE.Mesh(geometry, tint);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 30), outline);
    for (const o of [fill, edges]) {
      o.matrixAutoUpdate = false;
      o.matrix.copy(object.matrixWorld);
      o.renderOrder = SELECTION_ORDER;
      o.raycast = () => {}; // a highlight never takes a click itself
    }
    group.add(fill, edges);
  }
  return group;
}

/** Free the outlines' own geometry (the tint shares the building's, which is not ours to free). */
export function disposeHighlight(group: THREE.Group): void {
  group.traverse((o) => {
    if (o instanceof THREE.LineSegments) o.geometry.dispose();
  });
}
