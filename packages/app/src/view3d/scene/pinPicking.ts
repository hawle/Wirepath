import type { Plan } from "@wirepath/engine";
import * as THREE from "three";
import { DROP_REACH_MM, dropHitAt, type DropHandle } from "../../routing/drops.ts";
import type { P3, RunHandle, WaypointSpot } from "../../routing/pins.ts";
import type { SceneBuild } from "./buildScene.ts";
import { M, V } from "./geometry.ts";
import type { DrawnRun } from "./layers/routes.ts";
import { shownInTree } from "./picking.ts";
import { tagOf } from "./tags.ts";

/*
 * Drag and pin in 3D (#190): what a press takes (a run's ⊕ handle, a ◆, or with Alt one cable's
 * run), and where the pointer is on the drag's plane. The same rules as on the plan (pinTool.ts).
 */

/** How near the ray must pass a handle or a ◆ (mm): about the size they are drawn. */
const HANDLE_REACH_MM = 200;
const WAYPOINT_REACH_MM = 160;
/** And a cable's run, for Alt+drag (mm), as for picking runs. */
const RUN_REACH_MM = 70;

const closest = <T>(items: readonly T[], distance: (item: T) => number, within: number): T | null => {
  let best: { item: T; d: number } | null = null;
  for (const item of items) {
    const d = distance(item);
    if (d <= within && (best === null || d < best.d)) best = { item, d };
  }
  return best?.item ?? null;
};

/** The handle or ◆ under the ray (a handle first), or null. */
export function pinHitAt3d(
  handles: readonly RunHandle[],
  spots: readonly WaypointSpot[],
  raycaster: THREE.Raycaster,
): { readonly handle: RunHandle } | { readonly spot: WaypointSpot } | null {
  const off = (p: P3) => Math.sqrt(raycaster.ray.distanceSqToPoint(V(p.x, p.y, p.z))) * 1000;
  const handle = closest(handles, (h) => off(h.at), HANDLE_REACH_MM);
  if (handle !== null) return { handle };
  const spot = closest(spots, (s) => off(s.at), WAYPOINT_REACH_MM);
  return spot === null ? null : { spot };
}

/**
 * #191: the picked box's middle (drags the box), then the ring around it or a Drill point handle
 * (drags the Drill point), under the ray; null when none.
 */
export function dropHitAt3d(
  handles: readonly DropHandle[],
  box: Plan["boxes"][number] | null,
  raycaster: THREE.Raycaster,
): ReturnType<typeof dropHitAt> {
  const off = (p: P3) => Math.sqrt(raycaster.ray.distanceSqToPoint(V(p.x, p.y, p.z))) * 1000;
  return dropHitAt(handles, box, off, DROP_REACH_MM);
}

/**
 * Alt+drag: the one cable whose attic or wall-zone run the ray passes nearest, and the point of
 * the run there (plan mm). Null when none is within reach (hidden ones never are).
 */
export function cableRunAt3d(
  build: Pick<SceneBuild, "root">,
  plan: Plan,
  raycaster: THREE.Raycaster,
): { readonly cableId: string; readonly grabbed: P3 } | null {
  const kinds = new Map(plan.segments.map((s) => [s.id, s.kind]));
  build.root.updateMatrixWorld();
  const onRay = new THREE.Vector3();
  const onRun = new THREE.Vector3();
  const found: { cableId: string; grabbed: P3; d: number }[] = [];
  build.root.traverse((object) => {
    const tag = tagOf(object);
    if (tag?.kind !== "cable" || !shownInTree(object)) return;
    for (const run of object.userData.runs as readonly DrawnRun[]) {
      const kind = kinds.get(run.segmentId);
      if ((kind !== "attic" && kind !== "wall-zone") || run.a.z !== run.b.z) continue;
      const a = V(run.a.x, run.a.y, run.a.z).applyMatrix4(object.matrixWorld);
      const b = V(run.b.x, run.b.y, run.b.z).applyMatrix4(object.matrixWorld);
      const d = raycaster.ray.distanceSqToSegment(a, b, onRay, onRun);
      if (d > M(RUN_REACH_MM) ** 2) continue;
      const length = a.distanceTo(b);
      const t = length === 0 ? 0 : a.distanceTo(onRun) / length;
      const grabbed = {
        x: run.a.x + t * (run.b.x - run.a.x),
        y: run.a.y + t * (run.b.y - run.a.y),
        z: run.a.z,
      };
      found.push({ cableId: tag.id, grabbed, d });
    }
  });
  const best = closest(found, (f) => f.d, Infinity);
  return best === null ? null : { cableId: best.cableId, grabbed: best.grabbed };
}

/** Where the ray meets the level plane at height `z` (absolute mm), in plan mm; null when it does not. */
export function pointOnPlane(raycaster: THREE.Raycaster, z: number): { x: number; y: number } | null {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -M(z));
  const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  return hit === null ? null : { x: hit.x * 1000, y: hit.z * 1000 };
}
