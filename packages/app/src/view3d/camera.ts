import * as THREE from "three";
import type { Preset } from "./view3dStore.ts";

/** A camera position and the point it looks at, in metres. */
export interface Pose {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
}

/** The camera never looks up from below the ground: it stays just above the target's horizon. */
export const MAX_POLAR_ANGLE = Math.PI * 0.49;

/** Where a preset puts the camera for a building's box: always looking at the box's centre. */
export function presetPose(bounds: THREE.Box3, preset: Preset): Pose {
  const target = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const r = Math.max(size.x, size.z, 6);
  const { x, y, z } = target;
  const position =
    preset === "top"
      ? // Straight down, nudged south so "up" on screen stays plan north.
        new THREE.Vector3(x, y + r * 1.8, z + 0.01)
      : preset === "front"
        ? new THREE.Vector3(x, y + r * 0.25, z + r * 1.6)
        : preset === "oblique"
          ? new THREE.Vector3(x + r * 0.9, y + r * 0.95, z + r * 1.15)
          : // AutoCAD-style isometric views: plan north is -z, east is +x; the camera sits on that corner.
            new THREE.Vector3(
              x + (preset === "se" || preset === "ne" ? 1 : -1) * r * 0.85,
              y + r * 0.85,
              z + (preset === "sw" || preset === "se" ? 1 : -1) * r * 0.85,
            );
  return { position, target };
}

/**
 * The camera, kept while the app is open (turning the 3D panel off and on again keeps the view)
 * and gone when it is reopened. Never saved in the project.
 */
export const cameraMemory: { json: string | null } = { json: null };

export const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
