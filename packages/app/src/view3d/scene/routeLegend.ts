import * as THREE from "three";
import type { SceneBuild } from "./buildScene.ts";
import { isRoutePart } from "./layers/routes.ts";
import { tagOf } from "./tags.ts";

/*
 * The Circuit legend (#185) in 3D: a hidden Circuit's cables are not drawn (a Drill point or a Crossing goes
 * when every cable through it is hidden), and while a Circuit is hovered in the legend its cables
 * stay lit and the others dim, as in 2D. Nothing is rebuilt: meshes are hidden and dimmed in place.
 */

export interface RouteLegend {
  readonly hiddenCircuits: readonly string[];
  readonly hoverCircuit: string | null;
  /** Re-optimize's proposal is drawn over them (#189): every cable dims, the marks (the proposal draws its own) hide. */
  readonly underProposal?: boolean;
}

/** A dimmed cable shows at this opacity (2D uses 0.2 too). */
const DIM_OPACITY = 0.2;

const dimmedCopies = new WeakMap<THREE.Material, THREE.Material>();

function dimmedOf(material: THREE.Material): THREE.Material {
  let copy = dimmedCopies.get(material);
  if (copy === undefined) {
    copy = material.clone();
    copy.transparent = true;
    copy.depthWrite = false;
    copy.opacity = DIM_OPACITY;
    copy.userData = { ...material.userData, legendDimmed: true };
    dimmedCopies.set(material, copy);
  }
  return copy;
}

export interface RouteLegendView {
  /** Show the build's cables as the legend says, putting back whatever an earlier call changed. */
  apply(build: SceneBuild, legend: RouteLegend): void;
  /** Every cable, Drill point and Crossing shown and undimmed again. */
  clear(): void;
}

export function createRouteLegendView(): RouteLegendView {
  const dimmed = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const hidden = new Set<THREE.Object3D>();
  const clear = () => {
    for (const [mesh, material] of dimmed) mesh.material = material;
    dimmed.clear();
    for (const object of hidden) object.visible = true;
    hidden.clear();
  };
  return {
    clear,
    apply(build, { hiddenCircuits, hoverCircuit, underProposal = false }) {
      clear();
      if (hiddenCircuits.length === 0 && hoverCircuit === null && !underProposal) return;
      const off = new Set(hiddenCircuits);
      const hiddenCables = new Set<string>();
      const marks: THREE.Mesh[] = [];
      for (const part of build.parts.values()) {
        if (!isRoutePart(part.id)) continue;
        part.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const tag = tagOf(object);
          if (tag?.kind === "drill" || tag?.kind === "crossing") marks.push(object);
          if (tag?.kind !== "cable") return;
          const circuitId = object.userData.circuitId as string;
          if (off.has(circuitId)) {
            hiddenCables.add(tag.id);
            object.visible = false;
            hidden.add(object);
          } else if (underProposal || (hoverCircuit !== null && circuitId !== hoverCircuit)) {
            const material = object.material as THREE.Material | THREE.Material[];
            dimmed.set(object, material);
            object.material = Array.isArray(material) ? material.map(dimmedOf) : dimmedOf(material);
          }
        });
      }
      for (const mark of marks) {
        const cables = tagOf(mark)?.cableIds ?? [];
        if (underProposal || (cables.length > 0 && cables.every((id) => hiddenCables.has(id)))) {
          mark.visible = false;
          hidden.add(mark);
        }
      }
    },
  };
}
