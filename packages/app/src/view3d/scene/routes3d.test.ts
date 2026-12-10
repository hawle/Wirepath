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
import { circuitColors } from "../../circuits/colors.ts";
import { buildScene, type SceneBuild } from "./buildScene.ts";
import { createIsolateFade } from "./isolate.ts";
import { materialsFor } from "./materials.ts";
import { createRouteLegendView } from "./routeLegend.ts";
import type { Palette } from "./palette.ts";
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

/** The sample house, routed. */
let routed: Plan;
let result: RoutingResult;
beforeAll(async () => {
  const sample = await createProjectFromSample(createMemoryFolder());
  result = route(buildRoutingInput(sample.plan));
  routed = applyEdit(sample.plan, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs });
}, 20_000);

/** Every drawn object in the build with a tag of `kind`. */
function tagged(build: SceneBuild, kind: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  build.root.traverse((o) => {
    if (o instanceof THREE.Mesh && tagOf(o)?.kind === kind) out.push(o);
  });
  return out;
}

const hex = (m: THREE.Mesh) => `#${(m.material as THREE.MeshBasicMaterial).color.getHexString()}`;

describe("routes in 3D", () => {
  it("draws every routed cable in its Circuit's colour", () => {
    const build = buildScene(routed, materials, { routing: result });
    const cables = tagged(build, "cable");
    const routedCables = new Set(routed.routes.map((r) => r.cableId));
    expect(new Set(cables.map((m) => tagOf(m)!.id))).toEqual(routedCables);
    const colors = circuitColors(routed);
    const circuitOf = new Map(routed.cables.map((c) => [c.id, c.circuitId]));
    for (const mesh of cables) expect(hex(mesh)).toBe(colors.get(circuitOf.get(tagOf(mesh)!.id)!));
  });

  it("draws attic runs solid and the other runs dashed, cables side by side on a shared run", () => {
    const build = buildScene(routed, materials, { routing: result });
    type Run = { kind: string; a: object; b: object; triangles: [number, number] };
    const drawn = tagged(build, "cable").flatMap((mesh) =>
      (mesh.userData.runs as Run[]).map((run) => ({ mesh, run })),
    );
    // A solid run is one rod (4 sides, open: 8 triangles); a dashed run is several, apart.
    const rods = (run: Run) => (run.triangles[1] - run.triangles[0]) / 8;
    const attic = drawn.filter((d) => d.run.kind === "attic");
    expect(attic.length).toBeGreaterThan(0);
    expect(attic.every((d) => rods(d.run) === 1)).toBe(true);
    expect(drawn.some((d) => d.run.kind === "wall" && rods(d.run) > 1)).toBe(true);

    // Two cables on the same stretch are drawn apart, not on top of each other.
    const centre = ({ mesh, run }: (typeof drawn)[number]) => {
      const index = mesh.geometry.index!;
      const position = mesh.geometry.getAttribute("position");
      const box = new THREE.Box3();
      for (let i = run.triangles[0] * 3; i < run.triangles[1] * 3; i++)
        box.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, index.getX(i)));
      return box.getCenter(new THREE.Vector3());
    };
    const byStretch = new Map<string, (typeof drawn)[number][]>();
    for (const d of attic) {
      const key = JSON.stringify([d.run.a, d.run.b]);
      byStretch.set(key, [...(byStretch.get(key) ?? []), d]);
    }
    const shared = [...byStretch.values()].find((ds) => ds.length > 1)!;
    expect(shared).toBeDefined();
    expect(centre(shared[0]!).distanceTo(centre(shared[1]!))).toBeCloseTo(0.042);
  });

  it("draws the routing result's Drill points as rings", () => {
    const build = buildScene(routed, materials, { routing: result });
    const rings = tagged(build, "drill");
    expect(rings.length).toBe(result.drillPoints.length);
    expect(rings.every((m) => m.geometry instanceof THREE.TorusGeometry)).toBe(true);
    expect(tagged(buildScene(routed, materials), "drill")).toEqual([]);
  });

  it("draws each Crossing as amber bands, one per piece of route in the Avoid area", () => {
    expect(result.crossings.length).toBeGreaterThan(0);
    const build = buildScene(routed, materials, { routing: result });
    const bands = tagged(build, "crossing");
    const pieces = result.crossings.flatMap((c) => c.pieces.filter(([a, b]) => a.x !== b.x || a.y !== b.y));
    expect(bands).toHaveLength(pieces.length);
    expect(new Set(bands.map(hex))).toEqual(new Set(["#f5a524"]));
  });

  it("draws Room junction boxes as 20 cm amber cubes, outlined dark when the user placed them", () => {
    const placed = applyEdit(routed, {
      type: "addBox",
      spaceId: routed.boxes[0]!.spaceId,
      position: { x: routed.boxes[0]!.position.x + 500, y: routed.boxes[0]!.position.y, z: 2600 },
    });
    const build = buildScene(placed, materials);
    const cubes = tagged(build, "box");
    expect(new Set(cubes.map((m) => tagOf(m)!.id))).toEqual(new Set(placed.boxes.map((b) => b.id)));
    const size = new THREE.Box3().setFromObject(cubes[0]!).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(0.2);
    expect(cubes.every((m) => hex(m) === "#e8a33a")).toBe(true);
    const outline = (m: THREE.Mesh) =>
      `#${((m.children[0] as THREE.LineSegments).material as THREE.LineBasicMaterial).color.getHexString()}`;
    const user = cubes.filter((m) => /^box-[1-9]\d*$/.test(tagOf(m)!.id));
    expect(user.length).toBeGreaterThan(0);
    expect(user.every((m) => outline(m) === "#0f172a")).toBe(true);
    expect(cubes.filter((m) => !user.includes(m)).every((m) => outline(m) !== "#0f172a")).toBe(true);
  });
});

const routeParts = (build: SceneBuild) =>
  [...build.parts.keys()].filter((id) => id.startsWith("part-route:"));

describe("route parts are reused", () => {
  it("rebuilds no route, ring or box for the same Plan, nor while a device is dragged", () => {
    const first = buildScene(routed, materials, { routing: result });
    const again = buildScene(routed, materials, { previous: first, routing: result });
    expect(again.rebuilt).toEqual([]);
    const device = routed.devices.find((d) => d.mount === "wall")!;
    const dragged = applyEdit(routed, {
      type: "updateDevice",
      deviceId: device.id,
      changes: { offsetMm: (device.mount === "wall" ? device.offsetMm : 0) + 100 },
    });
    const preview = buildScene(dragged, materials, { previous: again, routing: result });
    expect(preview.rebuilt.filter((id) => /^part-(route|drill|box):/.test(id))).toEqual([]);
  });

  it("rebuilds only the cables a re-route moved", () => {
    const first = buildScene(routed, materials, { routing: result });
    const device = routed.devices.find(
      (d) => d.mount === "wall" && routed.cables.some((c) => c.to === d.id),
    )!;
    const moved = applyEdit(routed, {
      type: "updateDevice",
      deviceId: device.id,
      changes: { offsetMm: (device.mount === "wall" ? device.offsetMm : 0) + 400 },
    });
    const next = route(buildRoutingInput(moved));
    const rerouted = applyEdit(moved, { type: "setRoutes", routes: next.routes, routeLegs: next.routeLegs });
    const build = buildScene(rerouted, materials, { previous: first, routing: next });

    const pathsOf = (plan: Plan) => {
      const cableOf = new Map(plan.routes.map((r) => [r.id, r.cableId]));
      const out = new Map<string, string>();
      for (const s of plan.routeLegs) {
        const cable = cableOf.get(s.routeId)!;
        out.set(cable, (out.get(cable) ?? "") + JSON.stringify(s.path));
      }
      return out;
    };
    const before = pathsOf(routed);
    const after = pathsOf(rerouted);
    const changed = [...after.keys()].filter((c) => before.get(c) !== after.get(c));
    expect(changed.length).toBeGreaterThan(0);
    const rebuiltRoutes = build.rebuilt.filter((id) => id.startsWith("part-route:"));
    for (const cable of changed)
      expect(rebuiltRoutes.some((id) => id.startsWith(`part-route:${cable}:`))).toBe(true);
    expect(rebuiltRoutes.length).toBeLessThan(routeParts(build).length / 2);
  });
});

const shown = (o: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p !== null; p = p.parent) if (!p.visible) return false;
  return true;
};

describe("the Routes toggle and Isolate", () => {
  it("hides the routes and Drill points with Routes off, and keeps the boxes", () => {
    const build = buildScene(routed, materials, { routing: result });
    applyVisibility(build, { upTo: null, roof: true, routes: false });
    expect(tagged(build, "cable").some(shown)).toBe(false);
    expect(tagged(build, "drill").some(shown)).toBe(false);
    expect(tagged(build, "box").every(shown)).toBe(true);
    applyVisibility(build, { upTo: null, roof: true, routes: true });
    expect(tagged(build, "cable").every(shown)).toBe(true);
  });

  it("fades the cables and boxes outside an isolated room", () => {
    const build = buildScene(routed, materials, { routing: result });
    const box = routed.boxes[0]!;
    const room = box.spaceId;
    const inRoom = new Set([
      ...routed.devices.filter((d) => d.spaceId === room).map((d) => d.id),
      ...routed.boxes.filter((b) => b.spaceId === room).map((b) => b.id),
    ]);
    const kept = new Set(
      routed.cables.filter((c) => inRoom.has(c.from) || inRoom.has(c.to)).map((c) => c.id),
    );
    createIsolateFade().apply(build, routed, room);
    const faded = (m: THREE.Mesh) => (m.material as THREE.Material).userData.isolateFaded === true;
    const cables = tagged(build, "cable");
    expect(cables.some((m) => kept.has(tagOf(m)!.id))).toBe(true);
    for (const m of cables) expect(faded(m)).toBe(!kept.has(tagOf(m)!.id));
    for (const m of tagged(build, "box"))
      expect(faded(m)).toBe(tagOf(m)!.id !== box.id && !inRoom.has(tagOf(m)!.id));
    for (const m of tagged(build, "drill"))
      expect(faded(m)).toBe(!(tagOf(m)!.cableIds ?? []).some((id) => kept.has(id)));
  });
});

describe("the Circuit legend in 3D", () => {
  const circuitOf = (id: string) => routed.cables.find((c) => c.id === id)!.circuitId;

  it("hides a hidden Circuit's cables and the Drill points only they pass, and shows them again", () => {
    const build = buildScene(routed, materials, { routing: result });
    const hiddenCircuit = circuitOf(tagOf(tagged(build, "cable")[0]!)!.id);
    const view = createRouteLegendView();
    view.apply(build, { hiddenCircuits: [hiddenCircuit], hoverCircuit: null });
    for (const m of tagged(build, "cable")) expect(m.visible).toBe(circuitOf(tagOf(m)!.id) !== hiddenCircuit);
    for (const m of tagged(build, "drill")) {
      const onlyHidden = tagOf(m)!.cableIds!.every((id) => circuitOf(id) === hiddenCircuit);
      expect(m.visible).toBe(!onlyHidden);
    }
    view.apply(build, { hiddenCircuits: [], hoverCircuit: null });
    expect([...tagged(build, "cable"), ...tagged(build, "drill")].every((m) => m.visible)).toBe(true);
  });

  it("lights the hovered Circuit's cables and dims the rest", () => {
    const build = buildScene(routed, materials, { routing: result });
    const lit = circuitOf(tagOf(tagged(build, "cable")[0]!)!.id);
    const view = createRouteLegendView();
    const opacity = (m: THREE.Mesh) => (m.material as THREE.Material).opacity;
    view.apply(build, { hiddenCircuits: [], hoverCircuit: lit });
    const cables = tagged(build, "cable");
    expect(cables.some((m) => circuitOf(tagOf(m)!.id) !== lit)).toBe(true);
    for (const m of cables) expect(opacity(m)).toBe(circuitOf(tagOf(m)!.id) === lit ? 1 : 0.2);
    view.clear();
    expect(cables.every((m) => opacity(m) === 1)).toBe(true);
  });

  it("dims every cable and hides the marks under a Re-optimize proposal, then puts them back", () => {
    const build = buildScene(routed, materials, { routing: result });
    const view = createRouteLegendView();
    const opacity = (m: THREE.Mesh) => (m.material as THREE.Material).opacity;
    view.apply(build, { hiddenCircuits: [], hoverCircuit: null, underProposal: true });
    expect(tagged(build, "cable").length).toBeGreaterThan(0);
    for (const m of tagged(build, "cable")) expect(opacity(m)).toBe(0.2);
    for (const m of [...tagged(build, "drill"), ...tagged(build, "crossing")]) expect(m.visible).toBe(false);
    view.apply(build, { hiddenCircuits: [], hoverCircuit: null });
    for (const m of tagged(build, "cable")) expect(opacity(m)).toBe(1);
    for (const m of tagged(build, "drill")) expect(m.visible).toBe(true);
  });

  it("works with Isolate: the fade goes over the dimmed cables, and both come off cleanly", () => {
    const build = buildScene(routed, materials, { routing: result });
    const cables = tagged(build, "cable");
    const originals = new Map(cables.map((m) => [m, m.material]));
    const lit = circuitOf(tagOf(cables[0]!)!.id);
    const view = createRouteLegendView();
    const fade = createIsolateFade();
    // As the 3D view does on every change: Isolate's fade off, the legend, then the fade again.
    const show = (hoverCircuit: string | null, isolate: boolean) => {
      fade.clear();
      view.apply(build, { hiddenCircuits: [], hoverCircuit });
      if (isolate) fade.apply(build, routed, routed.boxes[0]!.spaceId);
    };
    show(lit, true);
    show(null, true);
    expect(cables.some((m) => (m.material as THREE.Material).userData.legendDimmed === true)).toBe(false);
    show(lit, false);
    show(null, false);
    for (const m of cables) expect(m.material).toBe(originals.get(m));
  });
});
