import * as THREE from "three";
import type { RoutePart } from "../../routing/routeHit.ts";
import type { RoutePick } from "../../routing/routePick.ts";
import type { SelectionItem } from "../../session/selection.ts";
import type { SceneBuild } from "./buildScene.ts";
import { M, V } from "./geometry.ts";
import type { DrawnRun } from "./layers/routes.ts";
import { pickList, selectionItemOf, shownInTree } from "./picking.ts";
import { tagOf } from "./tags.ts";

/*
 * Picking on the 3D Routes layer (#186): a run, a Drill point, a Crossing or a Room junction box.
 * The rods and rings are thin, so runs and Drill points are hit within a reach of the ray rather
 * than on their triangles. Boxes and Drill points rank first, then Crossings, then runs; the
 * nearest wins within a rank. Hidden things (the Routes toggle, the legend, Show Levels up to …)
 * are never hit.
 */

/** How near the ray must pass a run or a Drill point (mm). */
const RUN_REACH_MM = 70;
const DRILL_REACH_MM = 90;

const RANK = { box: 0, drill: 0, crossing: 1, run: 2 } as const;

interface Hit {
  readonly pick: RoutePick;
  readonly rank: number;
  readonly distance: number;
}

/** The ends of a run in world space (the mesh's group may move it). */
function runEnds(object: THREE.Object3D, run: DrawnRun): [THREE.Vector3, THREE.Vector3] {
  return [
    V(run.a.x, run.a.y, run.a.z).applyMatrix4(object.matrixWorld),
    V(run.b.x, run.b.y, run.b.z).applyMatrix4(object.matrixWorld),
  ];
}

type Ends = Pick<DrawnRun, "a" | "b">;
const sameEnds = (u: Ends, v: Ends) =>
  u.a.x === v.a.x &&
  u.a.y === v.a.y &&
  u.a.z === v.a.z &&
  u.b.x === v.b.x &&
  u.b.y === v.b.y &&
  u.b.z === v.b.z;

/** The best run, Drill point, Crossing or box under the ray, or null. */
export function routePickAt3d(
  build: Pick<SceneBuild, "root">,
  raycaster: THREE.Raycaster,
  part?: RoutePart,
): RoutePick | null {
  const marks = part !== "lines";
  const lines = part !== "marks";
  build.root.updateMatrixWorld();
  const ray = raycaster.ray;
  const hits: Hit[] = [];
  const cables: THREE.Mesh[] = [];
  const onRay = new THREE.Vector3();
  build.root.traverse((object) => {
    const tag = tagOf(object);
    if (tag === undefined || !shownInTree(object)) return;
    switch (tag.kind) {
      case "box":
      case "crossing": {
        const kind = tag.kind as "box" | "crossing";
        if (kind === "box" ? !marks : !lines) return;
        const hit = raycaster.intersectObject(object, false)[0];
        if (hit !== undefined)
          hits.push({ pick: { kind, id: tag.id }, rank: RANK[kind], distance: hit.distance });
        return;
      }
      case "drill": {
        if (!marks) return;
        const at = object.getWorldPosition(new THREE.Vector3());
        if (ray.distanceSqToPoint(at) > M(DRILL_REACH_MM) ** 2) return;
        hits.push({
          pick: { kind: "drill", id: tag.id },
          rank: RANK.drill,
          distance: ray.origin.distanceTo(at),
        });
        return;
      }
      case "cable": {
        cables.push(object as THREE.Mesh);
        if (!lines) return;
        for (const run of object.userData.runs as readonly DrawnRun[]) {
          const [a, b] = runEnds(object, run);
          if (ray.distanceSqToSegment(a, b, onRay) > M(RUN_REACH_MM) ** 2) continue;
          hits.push({
            pick: { kind: "run", segmentId: run.segmentId, a: run.a, b: run.b, cableIds: [tag.id] },
            rank: RANK.run,
            distance: ray.origin.distanceTo(onRay),
          });
        }
        return;
      }
    }
  });
  const best = hits.sort((u, v) => u.rank - v.rank || u.distance - v.distance)[0];
  if (best === undefined) return null;
  if (best.pick.kind !== "run") return best.pick;
  // Every shown cable side by side on the run.
  const run = best.pick;
  const cableIds = cables
    .filter((mesh) => (mesh.userData.runs as readonly DrawnRun[]).some((r) => sameEnds(r, run)))
    .map((mesh) => tagOf(mesh)!.id);
  return { ...run, cableIds: [...new Set(cableIds)].sort() };
}

/** What a left click in the 3D view does: select something, pick on the Routes layer, or neither. */
export type ClickPick = { readonly select: SelectionItem } | { readonly route: RoutePick } | null;

/**
 * A left click, as in 2D: a device wins when it is the best pickable hit; then, with the Select
 * tool and Routes on, a box or Drill point; then an Opening when it is the best pickable hit; then
 * a Crossing or run; then the other pickables (dividers, Walls, rooms …).
 */
export function clickPick(
  build: Pick<SceneBuild, "root" | "pickables">,
  raycaster: THREE.Raycaster,
  { routes }: { readonly routes: boolean },
): ClickPick {
  const best = pickList(build.pickables, raycaster)[0];
  if (best?.kind === "device") return { select: selectionItemOf(best) };
  const mark = routes ? routePickAt3d(build, raycaster, "marks") : null;
  if (mark !== null) return { route: mark };
  if (best?.kind === "opening") return { select: selectionItemOf(best) };
  const line = routes ? routePickAt3d(build, raycaster, "lines") : null;
  if (line !== null) return { route: line };
  return best === undefined ? null : { select: selectionItemOf(best) };
}
