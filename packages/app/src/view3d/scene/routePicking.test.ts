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
import { buildScene, type SceneBuild } from "./buildScene.ts";
import { V } from "./geometry.ts";
import type { DrawnRun } from "./layers/routes.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";
import { pickList } from "./picking.ts";
import { clickPick, routePickAt3d } from "./routePicking.ts";
import { createRouteLegendView } from "./routeLegend.ts";
import { createRoutePickView, PICKED_COLOR } from "./routePickView.ts";
import { PICK_FADE } from "../../routing/routePick.ts";
import { routesPickable } from "../../routing/pickRoute.ts";
import { routingStore } from "../../routing/routingStore.ts";
import { sessionStore } from "../../session/store.ts";
import { tagOf } from "./tags.ts";
import { applyVisibility } from "./visibility.ts";

const grey = new THREE.Color(0.5, 0.5, 0.5);
const palette = Object.fromEntries(
  [
    "paper",
    "slab",
    "wall",
    "ceiling",
    "glass",
    "room",
    "device",
    "accent",
    "warn",
    "trunk",
    "avoid",
    "keepout",
  ].map((k) => [k, grey]),
) as unknown as Palette;
const materials = materialsFor(palette);
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

let routed: Plan;
let result: RoutingResult;
let build: SceneBuild;
beforeAll(async () => {
  const sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, segments: result.segments });
  build = buildScene(routed, materials, { routing: result });
  applyVisibility(build, { upTo: null, roof: false });
}, 20_000);

/** A ray straight down onto a point (three.js space) from 3 m above it. */
const down = (at: THREE.Vector3) =>
  new THREE.Raycaster(at.clone().add(new THREE.Vector3(0, 3, 0)), new THREE.Vector3(0, -1, 0));

function meshes(kind: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  build.root.traverse((o) => {
    if (o instanceof THREE.Mesh && tagOf(o)?.kind === kind) out.push(o);
  });
  return out;
}

/** The longest attic run drawn, the middle of it, and every cable drawn on it. */
function longAtticRun() {
  const runs = meshes("cable").flatMap((mesh) =>
    (mesh.userData.runs as DrawnRun[]).map((run) => ({ cableId: tagOf(mesh)!.id, run })),
  );
  const length = (r: DrawnRun) => Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y);
  const attic = runs.filter((r) => r.run.kind === "attic");
  const best = attic.reduce((u, v) => (length(v.run) > length(u.run) ? v : u));
  const same = (r: DrawnRun) =>
    r.a.x === best.run.a.x && r.a.y === best.run.a.y && r.b.x === best.run.b.x && r.b.y === best.run.b.y;
  const mid = V((best.run.a.x + best.run.b.x) / 2, (best.run.a.y + best.run.b.y) / 2, best.run.a.z);
  return {
    mid,
    run: best.run,
    cableIds: [...new Set(attic.filter((r) => same(r.run)).map((r) => r.cableId))].sort(),
  };
}

describe("picking routes in 3D", () => {
  it("picks a run with every cable side by side on it", () => {
    const { mid, run, cableIds } = longAtticRun();
    const pick = routePickAt3d(build, down(mid));
    expect(pick).toEqual({ kind: "run", segmentId: expect.any(String), a: run.a, b: run.b, cableIds });
  });

  it("picks a Drill point, a Crossing and a box", () => {
    const drill = result.drillPoints[0]!;
    expect(routePickAt3d(build, down(V(drill.position.x + 40, drill.position.y, drill.position.z)))).toEqual({
      kind: "drill",
      id: drill.id,
    });
    const crossing = result.crossings[0]!;
    const [a, b] = crossing.pieces[0]!;
    expect(routePickAt3d(build, down(V((a.x + b.x) / 2, (a.y + b.y) / 2, a.z - 30)))).toEqual({
      kind: "crossing",
      id: crossing.id,
    });
    const box = routed.boxes[0]!;
    const side = new THREE.Raycaster(
      V(box.position.x, box.position.y - 3000, box.position.z),
      new THREE.Vector3(0, 0, 1),
    );
    expect(routePickAt3d(build, side)).toEqual({ kind: "box", id: box.id });
  });

  it("selects a device over a run under the pointer", () => {
    // A ray down through a device that also passes a run, Drill point or box of the Routes layer.
    const device = meshes("device")
      .map((mesh) => ({ mesh, at: mesh.getWorldPosition(new THREE.Vector3()) }))
      .map(({ mesh, at }) => ({ mesh, ray: down(at) }))
      .find(({ ray }) => routePickAt3d(build, ray) !== null)!;
    expect(clickPick(build, device.ray, { routes: true })).toEqual({
      select: { kind: "device", id: tagOf(device.mesh)!.id },
    });
  });

  it("selects an Opening over a run passing it", () => {
    // A ray straight down through an Opening, near a face of its Wall, that first passes a run
    // (a wall-zone run along that face, above the Opening).
    const found = meshes("opening")
      .flatMap((mesh) => {
        const box = new THREE.Box3().setFromObject(mesh);
        const at = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const across = size.x < size.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
        const half = Math.min(size.x, size.z) / 2 - 0.005;
        return [-half, half].map((off) => ({ mesh, ray: down(at.clone().addScaledVector(across, off)) }));
      })
      .find(({ ray }) => routePickAt3d(build, ray)?.kind === "run");
    expect(found).toBeDefined();
    expect(clickPick(build, found!.ray, { routes: true })).toEqual({
      select: { kind: "opening", id: tagOf(found!.mesh)!.id },
    });
  });

  it("picks a box over the Opening under it", () => {
    // A ray straight up from just above the floor, through a door or window and on through the
    // Room junction box on the face above it (the box is nearer than the Drill point above it).
    const up = (at: THREE.Vector3) =>
      new THREE.Raycaster(new THREE.Vector3(at.x, 0.05, at.z), new THREE.Vector3(0, 1, 0));
    const found = meshes("box")
      .map((mesh) => ({ mesh, ray: up(mesh.getWorldPosition(new THREE.Vector3())) }))
      .find(({ ray }) => pickList(build.pickables, ray)[0]?.kind === "opening");
    expect(found).toBeDefined();
    expect(clickPick(build, found!.ray, { routes: true })).toEqual({
      route: { kind: "box", id: tagOf(found!.mesh)!.id },
    });
  });

  it("picks routes only with the Select tool and Routes on; else the click selects as before", () => {
    const { mid } = longAtticRun();
    const picked = clickPick(build, down(mid), { routes: true });
    expect(picked !== null && "route" in picked).toBe(true);
    const other = clickPick(build, down(mid), { routes: false });
    expect(other === null || "select" in other).toBe(true);
  });

  it("the 3D view's click passes routes only with the Select tool and while Routes is on", () => {
    sessionStore.setState({ tool: "select" });
    routingStore.setState({ routesOn: true });
    expect(routesPickable()).toBe(true);
    sessionStore.setState({ tool: "room" });
    expect(routesPickable()).toBe(false);
    sessionStore.setState({ tool: "select" });
    routingStore.setState({ routesOn: false });
    expect(routesPickable()).toBe(false);
    routingStore.setState({ routesOn: true });
  });

  it("never picks hidden cables (the Routes toggle, a hidden Circuit)", () => {
    const { mid, cableIds } = longAtticRun();
    applyVisibility(build, { upTo: null, roof: false, routes: false });
    expect(routePickAt3d(build, down(mid))).toBeNull();
    applyVisibility(build, { upTo: null, roof: false, routes: true });
    const legend = createRouteLegendView();
    const circuits = [...new Set(cableIds.map((id) => routed.cables.find((c) => c.id === id)!.circuitId))];
    legend.apply(build, { hiddenCircuits: circuits, hoverCircuit: null });
    expect(routePickAt3d(build, down(mid))?.kind ?? null).not.toBe("run");
    legend.clear();
  });
});

describe("a pick in 3D", () => {
  const opacity = (m: THREE.Mesh) => (m.material as THREE.Material).opacity;
  const boxCables = (boxId: string) =>
    routed.cables.filter((c) => c.from === boxId || c.to === boxId).map((c) => c.id);

  it("fades every cable, Drill point and box not lit, and puts back the materials", () => {
    const { cableIds, run } = longAtticRun();
    const view = createRoutePickView();
    const before = new Map(meshes("cable").map((m) => [m, m.material]));
    view.apply(build, {
      picked: { kind: "run", segmentId: run.segmentId, a: run.a, b: run.b, cableIds },
      lit: new Set(cableIds),
      boxCables,
    });
    for (const mesh of meshes("cable"))
      expect(opacity(mesh)).toBe(cableIds.includes(tagOf(mesh)!.id) ? 1 : PICK_FADE);
    const unlitDrill = meshes("drill").find((m) => !tagOf(m)!.cableIds!.some((id) => cableIds.includes(id)))!;
    expect(opacity(unlitDrill)).toBeCloseTo(PICK_FADE);
    expect(build.root.getObjectByName("picked-run")).toBeDefined();
    view.clear();
    for (const [mesh, material] of before) expect(mesh.material).toBe(material);
    expect(build.root.getObjectByName("picked-run")).toBeUndefined();
  });

  it("turns a picked box yellow and keeps the cables meeting there lit", () => {
    const box = routed.boxes[0]!;
    const view = createRoutePickView();
    view.apply(build, { picked: { kind: "box", id: box.id }, lit: new Set(boxCables(box.id)), boxCables });
    const cube = meshes("box").find((m) => tagOf(m)!.id === box.id)!;
    expect(`#${(cube.material as THREE.MeshBasicMaterial).color.getHexString()}`).toBe(PICKED_COLOR);
    const lit = meshes("cable").filter((m) => boxCables(box.id).includes(tagOf(m)!.id));
    expect(lit.length).toBeGreaterThan(0);
    for (const mesh of lit) expect(opacity(mesh)).toBe(1);
    view.clear();
  });
});
