import * as THREE from "three";
import { PICK_FADE, type RoutePick } from "../../routing/routePick.ts";
import type { SceneBuild } from "./buildScene.ts";
import { M, V } from "./geometry.ts";
import { tagOf } from "./tags.ts";

/*
 * A pick on the Routes layer in 3D (#186): its cables (or the isolated or hovered one) stay lit and
 * everything else on the layer fades (cables, Drill points, Crossings, boxes); the picked Drill
 * point, Crossing or box turns yellow, and a picked run gets a yellow sleeve. Nothing is rebuilt:
 * materials are swapped in place, like the legend (`routeLegend.ts`). Apply it after the legend
 * and before Isolate's fade.
 */

export const PICKED_COLOR = "#facc15";
/** The sleeve around a picked run (mm). */
const SLEEVE_RADIUS_MM = 50;

/** Faded copies of each material, per fade amount (a pick's, or a device selection's softer one). */
const fadedCopies = new Map<number, WeakMap<THREE.Material, THREE.Material>>();

function fadedOf(material: THREE.Material, fade: number): THREE.Material {
  let copies = fadedCopies.get(fade);
  if (copies === undefined) fadedCopies.set(fade, (copies = new WeakMap()));
  let copy = copies.get(material);
  if (copy === undefined) {
    copy = material.clone();
    copy.transparent = true;
    copy.depthWrite = false;
    copy.opacity = fade * (material.transparent ? material.opacity : 1);
    copy.userData = { ...material.userData, pickFaded: true };
    copies.set(material, copy);
  }
  return copy;
}

const pickedMaterial = new THREE.MeshBasicMaterial({ color: PICKED_COLOR });
pickedMaterial.userData = { picked: true };
const sleeveMaterial = new THREE.MeshBasicMaterial({
  color: PICKED_COLOR,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
});

export interface RoutePickLook {
  readonly picked: RoutePick | null;
  /** The cables that stay lit, or null when nothing is picked or isolated (`litCables`). */
  readonly lit: ReadonlySet<string> | null;
  /** The cables at each box (a box fades when none of them is lit). */
  readonly boxCables: (boxId: string) => readonly string[];
  /** How far the unlit ones fade (`fadeOf`); a pick's PICK_FADE when left out. */
  readonly fade?: number;
}

export interface RoutePickView {
  apply(build: SceneBuild, look: RoutePickLook): void;
  clear(): void;
}

export function createRoutePickView(): RoutePickView {
  const swapped = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  let sleeve: THREE.Mesh | null = null;
  const swap = (mesh: THREE.Mesh, to: (m: THREE.Material) => THREE.Material) => {
    const material = mesh.material as THREE.Material | THREE.Material[];
    swapped.set(mesh, material);
    mesh.material = Array.isArray(material) ? material.map(to) : to(material);
  };
  const clear = () => {
    for (const [mesh, material] of swapped) mesh.material = material;
    swapped.clear();
    if (sleeve !== null) {
      sleeve.removeFromParent();
      sleeve.geometry.dispose();
      sleeve = null;
    }
  };
  return {
    clear,
    apply(build, { picked, lit, boxCables, fade = PICK_FADE }) {
      const faded = (m: THREE.Material) => fadedOf(m, fade);
      clear();
      // With no pick, `lit` is the Supply path Isolate shows (#187).
      if (lit === null) return;
      const anyLit = (ids: readonly string[]) => ids.some((id) => lit.has(id));
      build.root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const tag = tagOf(object);
        if (tag === undefined) return;
        const isPicked =
          picked !== null && picked.kind !== "run" && picked.kind === tag.kind && picked.id === tag.id;
        if (isPicked) return swap(object, () => pickedMaterial);
        switch (tag.kind) {
          case "cable":
            if (!lit.has(tag.id)) swap(object, faded);
            return;
          case "drill":
          case "crossing":
            if (!anyLit(tag.cableIds ?? [])) swap(object, faded);
            return;
          case "box":
            if (!anyLit(boxCables(tag.id))) swap(object, faded);
            return;
        }
      });
      if (picked?.kind === "run") {
        const a = V(picked.a.x, picked.a.y, picked.a.z);
        const b = V(picked.b.x, picked.b.y, picked.b.z);
        const length = a.distanceTo(b);
        if (length === 0) return;
        const geometry = new THREE.CylinderGeometry(
          M(SLEEVE_RADIUS_MM),
          M(SLEEVE_RADIUS_MM),
          length,
          8,
          1,
          true,
        );
        geometry.applyQuaternion(
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()),
        );
        sleeve = new THREE.Mesh(geometry, sleeveMaterial);
        sleeve.name = "picked-run";
        sleeve.renderOrder = 1;
        sleeve.position.copy(a.clone().add(b).multiplyScalar(0.5));
        build.root.add(sleeve);
      }
    },
  };
}
