import {
  boxPositions,
  DEVICE_BOX_PITCH_MM,
  deviceFacing,
  deviceGroupOf,
  pointAlongFace,
  type Plan,
} from "@wirepath/engine";
import * as THREE from "three";
import type { LayerContext } from "../buildScene.ts";
import { symbolMaterial } from "../deviceSymbols.ts";
import { M } from "../geometry.ts";
import { tag } from "../tags.ts";

type Device = Plan["devices"][number];
type DeviceKind = Plan["catalog"]["deviceTypes"][number]["kind"];

/**
 * A device box in mm: `width` and `height` are its front face (the one with the symbol), `depth`
 * how far it stands out from its wall or hangs down from the ceiling. Kept in code, fixed per kind.
 */
interface BoxSize {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
}

/** The gap between two boxes one box apart (DEVICE_BOX_PITCH_MM), in mm, so that neighbours never touch. */
const BOX_GAP_MM = 3;

/** How far a Device group member of another kind (a wall light, an appliance) stands out, in mm at most. */
const GROUPED_DEPTH_MM = 100;

/**
 * The size of a device's box by kind and mount (only lights differ between ceiling and wall). A
 * socket or switch takes one box per position (`positions`: one per gang). In a Device group
 * (`grouped`) any other kind is drawn as its one box too, no deeper than GROUPED_DEPTH_MM, so the
 * members, one box apart, never overlap.
 */
export function deviceBoxSize(kind: DeviceKind, ceiling: boolean, positions = 1, grouped = false): BoxSize {
  const box = {
    width: positions * DEVICE_BOX_PITCH_MM - BOX_GAP_MM,
    height: DEVICE_BOX_PITCH_MM - BOX_GAP_MM,
  };
  if (grouped && kind !== "socket" && kind !== "switch")
    return { ...box, depth: Math.min(deviceBoxSize(kind, ceiling).depth, GROUPED_DEPTH_MM) };
  switch (kind) {
    case "socket":
    case "switch":
      return { ...box, depth: 40 };
    case "light":
      return ceiling ? { width: 300, height: 300, depth: 100 } : { width: 200, height: 200, depth: 100 };
    case "board":
      return { width: 600, height: 900, depth: 150 };
    case "appliance":
      return { width: 600, height: 600, depth: 600 };
  }
}

/**
 * One box per device (`device:<id>`), on the Level it stands on. A wall device is flat on its face
 * at its height, facing into the room (out of the building for an exterior-wall device); a ceiling
 * device hangs from the ceiling. Boxes are drawn as they are, even through a floor or a ceiling.
 * The 2D symbol is printed on the front face.
 *
 * Every device is placed on every build (its facing reads its Level's rooms, see `deviceFacing`),
 * which is cheap; its part's key is the placement and the symbol, so a part is built again only
 * when its box moves or changes. Dragging one device, or a face the others do not stand on,
 * leaves the other devices' parts alone.
 */
export function deviceLayer({ plan, materials, level, part }: LayerContext): void {
  const levels = new Map(plan.levels.map((l) => [l.id, l]));
  const spaceLevel = new Map(plan.spaces.map((s) => [s.id, s.levelId]));
  const faces = new Map(plan.wallFaces.map((f) => [f.id, f]));
  for (const device of plan.devices) {
    const type = plan.catalog.deviceTypes.find((t) => t.id === device.type);
    if (type === undefined) continue;
    const levelId =
      device.mount === "ceiling" ? spaceLevel.get(device.spaceId) : faces.get(device.wallFaceId)?.levelId;
    const lvl = levelId === undefined ? undefined : levels.get(levelId);
    if (levelId === undefined || lvl === undefined) continue;
    const gangs = device.gangs ?? type.gangs;
    const grouped = deviceGroupOf(plan, device.id) !== undefined;
    const size = deviceBoxSize(type.kind, device.mount === "ceiling", boxPositions(plan, device), grouped);
    const placed = place(plan, device, size, lvl);
    if (placed === null) continue;
    part(
      level(levelId),
      `part-device:${device.id}`,
      // The box is all the part draws: where it is, how big, which way it faces and what is printed on it.
      [type, gangs, grouped, device.mount, levelId, placed.x, placed.y, placed.heightMm, placed.turn],
      (p) => {
        const front = symbolMaterial(materials, type, gangs, size.width / size.height);
        const ceiling = device.mount === "ceiling";
        const geometry = ceiling
          ? new THREE.BoxGeometry(M(size.width), M(size.depth), M(size.height))
          : new THREE.BoxGeometry(M(size.width), M(size.height), M(size.depth));
        // BoxGeometry faces: +x, -x, +y, -y, +z, -z. The symbol goes on the underside / the outer face.
        const body = materials.deviceBody;
        const mats = ceiling ? [body, body, body, front, body, body] : [body, body, body, body, front, body];
        const mesh = tag(new THREE.Mesh(geometry, mats), { kind: "device", id: device.id, levelId });
        mesh.name = `device:${device.id}`;
        mesh.position.set(M(placed.x), M(placed.heightMm), M(placed.y));
        mesh.rotation.y = placed.turn;
        p.group.add(mesh);
        p.pickables.push(mesh);
        mesh.updateMatrixWorld(true);
        p.boxes.set(device.id, new THREE.Box3().setFromObject(mesh));
      },
    );
  }
}

/** The middle of a device's box in plan mm and absolute height, and the turn about the vertical axis that faces its front out. */
function place(
  plan: Plan,
  device: Device,
  size: BoxSize,
  level: Plan["levels"][number],
): { x: number; y: number; heightMm: number; turn: number } | null {
  if (device.mount === "ceiling") {
    const ceilingMm = level.elevationMm + level.ceilingHeightMm;
    return { x: device.position.x, y: device.position.y, heightMm: ceilingMm - size.depth / 2, turn: 0 };
  }
  const face = plan.wallFaces.find((f) => f.id === device.wallFaceId);
  const facing = deviceFacing(plan, device);
  if (face === undefined || facing === null) return null;
  const on = pointAlongFace(face, device.offsetMm);
  return {
    x: on.x + (facing.x * size.depth) / 2,
    y: on.y + (facing.y * size.depth) / 2,
    heightMm: level.elevationMm + device.heightMm,
    turn: Math.atan2(facing.x, facing.y),
  };
}
