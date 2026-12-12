import { createMemoryFolder, createProjectFromSample, type Plan, type Warning } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { warningEntries } from "../../warnings/entries.ts";
import { buildScene, type SceneBuild } from "./buildScene.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";
import { applyMarkerVisibility, buildWarningMarkers, warningMaterialsFor } from "./warningMarkers.ts";

const grey = new THREE.Color(0.5, 0.5, 0.5);
const palette: Palette = {
  paper: grey,
  slab: grey,
  wall: grey,
  ceiling: grey,
  glass: grey,
  room: grey,
  device: grey,
  accent: grey,
  warn: new THREE.Color(1, 0.6, 0),
  trunk: grey,
  avoid: grey,
  keepout: grey,
  linked: grey,
};
const materials = materialsFor(palette);
const look = warningMaterialsFor(materials);

let plan: Plan;
let build: SceneBuild;
beforeAll(async () => {
  plan = (await createProjectFromSample(createMemoryFolder())).plan;
  build = buildScene(plan, materials);
});

const entries = (...objectIds: string[][]) =>
  warningEntries(
    plan,
    objectIds.map((ids): Warning => ({
      ruleId: "device-outside-room",
      severity: "warning",
      objectIds: ids,
      message: "m",
    })),
  );
const names = (g: THREE.Group) => g.children.map((c) => c.name);

describe("3D Warning markers", () => {
  it("an object with a Warning carries a marker over its box; clearing the Warning removes it", () => {
    const some = buildWarningMarkers(plan, build.boxes, entries(["device-1"]), look);
    expect(names(some)).toEqual(["warning-marker:device-outside-room:device-1"]);
    const marker = some.children[0]!;
    const box = build.boxes.get("device-1")!;
    expect(marker.position.distanceTo(box.getCenter(new THREE.Vector3()))).toBeLessThan(1e-6);
    expect(buildWarningMarkers(plan, build.boxes, [], look).children).toHaveLength(0);
  });

  it("leaves the switch-link Warnings unmarked: they show on the Circuits tab", () => {
    const light = plan.devices.find((d) => d.type === "light-ceiling")!;
    const unswitched = warningEntries(plan, [
      { ruleId: "light-not-switched", severity: "warning", objectIds: [light.id], message: "m" },
    ]);
    expect(buildWarningMarkers(plan, build.boxes, unswitched, look).children).toHaveLength(0);
  });

  it("marks a Wall face on its Wall, and a Level on its roof or attic floor", () => {
    const face = plan.walls[0]!.faceIds[0]!;
    const g = buildWarningMarkers(plan, build.boxes, entries([face], [plan.levels[0]!.id]), look);
    expect(g.children).toHaveLength(2);
  });

  it("skips objects that are not drawn", () => {
    expect(buildWarningMarkers(plan, build.boxes, entries(["nope"]), look).children).toHaveLength(0);
  });

  it("hides markers of hidden Levels and of the roof when the Roof switch is off", () => {
    const levelId = plan.levels[0]!.id;
    const g = buildWarningMarkers(plan, build.boxes, entries(["device-1"], [levelId]), look);
    const [device, roof] = g.children;
    expect(roof!.userData.roof).toBe(true);
    applyMarkerVisibility(g, build.levels, false);
    expect(device!.visible).toBe(true);
    expect(roof!.visible).toBe(false);
    const level = build.levels.get((device!.userData.tag as { levelId: string }).levelId)!;
    level.visible = false;
    applyMarkerVisibility(g, build.levels, true);
    expect(device!.visible).toBe(false);
    level.visible = true;
  });
});
