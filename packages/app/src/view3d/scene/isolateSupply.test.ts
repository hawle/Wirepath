import {
  applyEdit,
  buildRoutingInput,
  createMemoryFolder,
  createProjectFromSample,
  route,
  supplyPath,
  type Plan,
} from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildScene } from "./buildScene.ts";
import { createIsolateFade } from "./isolate.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";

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

/** Whether every material on an object is a faded one. */
const faded = (o: THREE.Object3D | undefined) => {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[];
  return (Array.isArray(m) ? m : [m]).every((x) => x.userData.isolateFaded === true);
};

let routed: Plan;
beforeAll(async () => {
  const sample = (await createProjectFromSample(createMemoryFolder())).plan;
  const result = route(buildRoutingInput(sample));
  routed = applyEdit(sample, { type: "setRoutes", routes: result.routes, routeLegs: result.routeLegs });
}, 20_000);

describe("Isolate a Supply path in 3D", () => {
  it("fades the rooms and the devices off the path, and keeps the path's end devices", () => {
    const build = buildScene(routed, materials);
    const direct = routed.cables.find((c) => c.kind === "direct")!;
    const box = createIsolateFade().applySupply(build, routed, supplyPath(routed, direct.to));
    const at = (name: string) => build.root.getObjectByName(name);
    expect(faded(at(`device:${direct.to}`))).toBe(false);
    const other = routed.devices.find((d) => d.id !== direct.to && d.id !== direct.from)!;
    expect(faded(at(`device:${other.id}`))).toBe(true);
    const room = routed.spaces.find((s) => s.kind === "room")!;
    expect(faded(at(`room:${room.id}`))).toBe(true);
    expect(box).not.toBeNull();
  });

  it("puts everything back when cleared", () => {
    const build = buildScene(routed, materials);
    const fade = createIsolateFade();
    const room = routed.spaces.find((s) => s.kind === "room")!;
    const direct = routed.cables.find((c) => c.kind === "direct")!;
    fade.applySupply(build, routed, supplyPath(routed, direct.to));
    fade.clear();
    expect(faded(build.root.getObjectByName(`room:${room.id}`))).toBe(false);
  });
});
