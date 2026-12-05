import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  type Plan,
  type RoutingResult,
} from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { dropHandles } from "../../routing/drops.ts";
import { runHandles, waypointSpots } from "../../routing/pins.ts";
import { buildScene, type SceneBuild } from "./buildScene.ts";
import { V } from "./geometry.ts";
import type { DrawnRun } from "./layers/routes.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";
import { cableRunAt3d, dropHitAt3d, pinHitAt3d, pointOnPlane } from "./pinPicking.ts";
import { tagOf } from "./tags.ts";
import { applyVisibility } from "./visibility.ts";

const grey = new THREE.Color(0.5, 0.5, 0.5);
const palette = new Proxy({}, { get: () => grey }) as unknown as Palette;
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

let routed: Plan;
let result: RoutingResult;
let build: SceneBuild;
beforeAll(async () => {
  const sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, segments: result.segments });
  build = buildScene(routed, materialsFor(palette), { routing: result });
  applyVisibility(build, { upTo: null, roof: false });
}, 20_000);

const down = (at: THREE.Vector3) =>
  new THREE.Raycaster(at.clone().add(new THREE.Vector3(0, 3, 0)), new THREE.Vector3(0, -1, 0));

/** The longest attic run drawn in 3D, with the cables on it. */
function longAtticRun() {
  const runs: { cableId: string; run: DrawnRun }[] = [];
  build.root.traverse((o) => {
    if (tagOf(o)?.kind === "cable")
      for (const run of o.userData.runs as DrawnRun[]) runs.push({ cableId: tagOf(o)!.id, run });
  });
  const attic = runs.filter((r) => r.run.kind === "attic");
  const length = (r: DrawnRun) => Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y);
  return attic.reduce((u, v) => (length(v.run) > length(u.run) ? v : u));
}

describe("drag and pin in 3D: what a press takes", () => {
  it("takes the picked run's handle, then a Waypoint", () => {
    const { run, cableId } = longAtticRun();
    const pick = { kind: "run" as const, segmentId: run.segmentId, a: run.a, b: run.b, cableIds: [cableId] };
    const handles = runHandles(routed, pick, null, []);
    expect(handles).toHaveLength(1);
    const h = handles[0]!;
    expect(pinHitAt3d(handles, [], down(V(h.at.x, h.at.y, h.at.z)))).toEqual({ handle: h });
    const pinned = applyEdit(routed, {
      type: "addWaypoints",
      cableIds: [routed.cables[0]!.id],
      position: { x: 0, y: 0, z: 2950 },
    });
    const spots = waypointSpots(pinned, []);
    expect(pinHitAt3d([], spots, down(V(0, 0, 2950)))).toEqual({ spot: spots[0] });
    expect(pinHitAt3d([], spots, down(V(1000, 0, 2950)))).toBeNull();
  });

  it("Alt: takes the one cable whose run the ray passes, at the point of the run there", () => {
    const { run } = longAtticRun();
    const mid = { x: (run.a.x + run.b.x) / 2, y: (run.a.y + run.b.y) / 2, z: run.a.z };
    const hit = cableRunAt3d(build, routed, down(V(mid.x, mid.y, mid.z)))!;
    expect(routed.cables.some((c) => c.id === hit.cableId)).toBe(true);
    expect(hit.grabbed.z).toBe(run.a.z);
    expect(Math.hypot(hit.grabbed.x - mid.x, hit.grabbed.y - mid.y)).toBeLessThan(100);
  });

  it("finds the pointer on the drag's plane", () => {
    const ray = new THREE.Raycaster(V(1000, 2000, 6000), new THREE.Vector3(0, -1, 0));
    expect(pointOnPlane(ray, 2950)).toEqual({ x: expect.closeTo(1000, 3), y: expect.closeTo(2000, 3) });
  });
});

describe("drag a box and its Drill point in 3D (#191): what a press takes", () => {
  it("takes the picked box's middle, then the ring around it, and nothing farther out", () => {
    const found = routed.boxes
      .map((box) => ({
        box,
        handles: dropHandles(routed, result.drillPoints, { kind: "box", id: box.id }, null, []),
      }))
      .find((x) => x.handles.length > 0)!;
    const { box, handles } = found;
    const p = box.position;
    expect(dropHitAt3d(handles, box, down(V(p.x, p.y, p.z)))).toEqual({ box });
    expect(dropHitAt3d(handles, box, down(V(p.x + 250, p.y, p.z)))).toEqual({ drop: handles[0] });
    expect(dropHitAt3d(handles, box, down(V(p.x + 600, p.y, p.z)))).toBeNull();
    // Not picked: neither.
    expect(dropHitAt3d([], null, down(V(p.x, p.y, p.z)))).toBeNull();
  });
});
