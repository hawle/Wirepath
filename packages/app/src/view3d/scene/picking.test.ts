import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildScene } from "./buildScene.ts";
import { buildHighlight, disposeHighlight } from "./highlight.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";
import { PICK_RANK, pickKindOfItem, pickList, rayAt, selectionItemOf, type Pick } from "./picking.ts";
import { selectionMaterialsFor } from "./selectionMaterials.ts";
import { applyVisibility } from "../scene/visibility.ts";
import { linkedLights } from "../../devices/linkedLights.ts";
import { tagOf } from "./tags.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
const loop = (...pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));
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
  warn: grey,
  trunk: grey,
  avoid: grey,
  keepout: grey,
  linked: grey,
};
const materials = materialsFor(palette);
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

function addBox(plan: Plan, levelId: string): Plan {
  let next = applyEdit(plan, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(0, 0), P(6000, 0), P(6000, 4000), P(0, 4000)),
  });
  next = applyEdit(next, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(200, 200), P(5800, 200), P(5800, 3800), P(200, 3800)),
  });
  return applyEdit(next, { type: "addRoom", levelId, point: P(3000, 2000), name: "Kitchen" });
}

/**
 * Ground floor: an enclosed room "Kitchen" 6 x 4 m, a socket on the inner south face (wall-face-5)
 * at 1000 along and 300 up, a Room divider across at x = 3000, a door in the south wall at 1000.
 * First floor: a box with a trunk Attic area.
 */
let plan: Plan;
beforeAll(async () => {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, { type: "addLevel", level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 } });
  p = addBox(p, "level-1");
  p = applyEdit(p, { type: "addLevel", level: { name: "First", elevationMm: 3000, ceilingHeightMm: 2500 } });
  p = addBox(p, "level-2");
  p = applyEdit(p, {
    type: "addDevice",
    deviceType: "socket",
    mount: "wall",
    wallFaceId: "wall-face-5",
    offsetMm: 1000,
    heightMm: 300,
  });
  p = applyEdit(p, { type: "addRoomDivider", levelId: "level-1", polyline: [P(3000, 200), P(3000, 3800)] });
  p = applyEdit(p, { type: "addOpening", wallFaceId: "wall-face-1", openingType: "door-90", offsetMm: 3500 });
  p = applyEdit(p, {
    type: "addAtticArea",
    levelId: "level-2",
    kind: "trunk",
    polygon: [P(1000, 1000), P(2000, 1000), P(2000, 2000), P(1000, 2000)],
  });
  // The first floor's room is not enclosed, so it has no floor.
  p = applyEdit(p, { type: "deleteWallFaces", faceIds: ["wall-face-13"] });
  plan = p;
});

const ray = (origin: [number, number, number], direction: [number, number, number]) =>
  new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
const kinds = (picks: readonly Pick[]) => picks.map((p) => p.kind);

describe("pickList", () => {
  it("puts a socket on a Wall before the Wall, from inside the room", () => {
    const build = buildScene(plan, materials);
    const socket = plan.devices[0]!;
    // Standing in the room, looking at the socket's face (x 1.2, 0.3 up, on the inner south face y 0.2).
    const picks = pickList(build.pickables, ray([1.2, 0.3, 2], [0, 0, -1]));
    expect(kinds(picks).slice(0, 2)).toEqual(["device", "wall"]);
    expect(picks[0]).toMatchObject({ id: socket.id, levelId: "level-1" });
    expect(selectionItemOf(picks[0]!)).toEqual({ kind: "device", id: socket.id });
  });

  it("ranks by kind first, then by distance within a kind", () => {
    const build = buildScene(plan, materials);
    // Along x at height 30 mm, through z = 2: west Wall, the divider, east Wall.
    const picks = pickList(build.pickables, ray([-1, 0.03, 2], [1, 0, 0]));
    expect(kinds(picks)).toEqual(["divider", "wall", "wall"]);
    const walls = picks.filter((p) => p.kind === "wall");
    expect(walls[0]!.distance).toBeLessThan(walls[1]!.distance);
    for (let i = 1; i < picks.length; i++) {
      const a = picks[i - 1]!;
      const b = picks[i]!;
      expect(a.rank <= b.rank).toBe(true);
    }
    expect(picks.map((p) => p.rank)).toEqual(picks.map((p) => PICK_RANK[p.kind]));
  });

  it("an Opening wins over the Wall it is cut in, and a room floor comes last", () => {
    const build = buildScene(plan, materials);
    // Through the door (x 3.5 .. 4.4), straight along z at 1 m.
    const through = pickList(build.pickables, ray([3.9, 1, -2], [0, 0, 1]));
    expect(through[0]!.kind).toBe("opening");
    // From above the floor between the divider and the east Wall: only the floor.
    const down = pickList(build.pickables, ray([4.5, 1, 2], [0, -1, 0]));
    expect(kinds(down)).toEqual(["room"]);
    expect(selectionItemOf(down[0]!)).toMatchObject({ kind: "space" });
  });

  it("takes an Attic area and the floor below it, and never a slab, the roof or the ground", () => {
    const build = buildScene(plan, materials);
    const picks = pickList(build.pickables, ray([1.5, 50, 1.5], [0, -1, 0]));
    expect(kinds(picks)).toEqual(["attic-area", "room"]);
    // Nothing selectable at all, over the open ground beside the house.
    expect(pickList(build.pickables, ray([-20, 50, -20], [0, -1, 0]))).toEqual([]);
  });

  it("leaves out what Show Levels up to … hides", () => {
    const build = buildScene(plan, materials);
    applyVisibility(build, { upTo: "level-1", roof: true });
    expect(kinds(pickList(build.pickables, ray([1.5, 50, 1.5], [0, -1, 0])))).toEqual(["room"]);
  });

  it("finds the object under a pixel through a camera", () => {
    const build = buildScene(plan, materials);
    const camera = new THREE.PerspectiveCamera(40, 2, 0.1, 100);
    camera.position.set(4.5, 20, 2);
    camera.lookAt(4.5, 0, 2);
    const rect = { left: 100, top: 50, width: 400, height: 200 };
    const picks = pickList(build.pickables, rayAt(camera, rect, 300, 150));
    expect(kinds(picks)[0]).toBe("room");
  });
});

describe("selection highlight", () => {
  it("maps selection kinds to what 3D draws", () => {
    expect(pickKindOfItem({ kind: "space", id: "x" })).toBe("room");
    expect(pickKindOfItem({ kind: "wall", id: "x" })).toBe("wall");
    expect(pickKindOfItem({ kind: "face", id: "x" })).toBeNull();
  });

  it("draws a tint and an outline over each selected object, none for nothing", () => {
    const build = buildScene(plan, materials);
    const look = selectionMaterialsFor(materials);
    const socket = plan.devices[0]!;
    const room = plan.spaces.find((s) => s.kind === "room" && s.levelId === "level-1")!;
    expect(buildHighlight(build, [], look).children).toHaveLength(0);
    const group = buildHighlight(
      build,
      [
        { kind: "device", id: socket.id },
        { kind: "space", id: room.id },
      ],
      look,
    );
    expect(group.children).toHaveLength(4);
    expect(group.children.filter((c) => c instanceof THREE.LineSegments)).toHaveLength(2);
    // A highlight never takes a click itself.
    expect(pickList(group.children, ray([1.5, 50, 1.5], [0, -1, 0]))).toEqual([]);
    disposeHighlight(group);
  });

  it("gives the lights a selected switch turns on the linked look, over each of them", () => {
    let p = applyEdit(plan, {
      type: "addDevice",
      deviceType: "light-ceiling",
      mount: "ceiling",
      levelId: "level-1",
      position: P(1500, 2000),
    });
    const lightId = p.devices.at(-1)!.id;
    p = applyEdit(p, {
      type: "addDevice",
      deviceType: "switch",
      mount: "wall",
      wallFaceId: "wall-face-5",
      offsetMm: 2500,
    });
    const switchId = p.devices.at(-1)!.id;
    const build = buildScene(p, materials);
    const look = selectionMaterialsFor(materials);
    const items = [...linkedLights(p, [{ kind: "device", id: switchId }]).keys()].map((id) => ({
      kind: "device" as const,
      id,
    }));
    const group = buildHighlight(build, items, look, "linked");
    expect(group.name).toBe("linked-highlight");
    const light = build.pickables.filter((o) => tagOf(o)?.id === lightId && o instanceof THREE.Mesh);
    expect(light.length).toBeGreaterThan(0);
    const fills = group.children.filter((c) => !(c instanceof THREE.LineSegments)) as THREE.Mesh[];
    const outlines = group.children.filter((c) => c instanceof THREE.LineSegments);
    expect(fills.map((f) => f.material)).toEqual(light.map(() => look.linkedTint));
    expect(outlines.map((o) => o.material)).toEqual(light.map(() => look.linkedOutline));
    light.forEach((mesh, i) => expect(fills[i]!.matrix.equals(mesh.matrixWorld)).toBe(true));
    disposeHighlight(group);
  });
});
