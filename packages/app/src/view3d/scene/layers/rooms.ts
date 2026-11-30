import type { LevelModel, Plan } from "@wirepath/engine";
import * as THREE from "three";
import type { PartContents } from "../buildScene.ts";
import { M, V } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { RENDER_ORDER } from "../materials.ts";
import { tag } from "../tags.ts";

type Space = Plan["spaces"][number];
type Divider = Plan["roomDividers"][number];
type Region = Extract<Space, { kind: "room" | "attic" }>["polygon"];

/** Floors and divider lines sit this far above the slab's top so they don't flicker against it. */
const FLOOR_LIFT_MM = 4;
const DIVIDER_LIFT_MM = 8;

/** A room's polygon (outline with holes) as a flat mesh at a height: plan y on three z. */
function floorGeometry(region: Region, heightMm: number): THREE.BufferGeometry {
  const ring = (pts: readonly { x: number; y: number }[]) =>
    pts.map((p) => new THREE.Vector2(M(p.x), -M(p.y)));
  const shape = new THREE.Shape(ring(region.outline));
  for (const hole of region.holes) shape.holes.push(new THREE.Path(ring(hole)));
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, M(heightMm), 0);
  return geometry;
}

/**
 * Into a Level's base part: a floor for each enclosed room (`rooms`), in the 2D room colour (no
 * labels, no Room-type tint), and a thin line for each Room divider.
 */
export function buildRooms(
  rooms: readonly Space[],
  dividers: readonly Divider[],
  { levelId, elevationMm }: LevelModel,
  materials: Materials,
  p: PartContents,
): void {
  for (const room of rooms) {
    if (room.kind === "outdoor") continue;
    const floor = tag(
      new THREE.Mesh(floorGeometry(room.polygon, elevationMm + FLOOR_LIFT_MM), materials.roomFloor),
      { kind: "room", id: room.id, levelId },
    );
    floor.name = `room:${room.id}`;
    floor.renderOrder = RENDER_ORDER.floor;
    p.group.add(floor);
    p.boxes.set(room.id, new THREE.Box3().setFromObject(floor));
  }
  for (const divider of dividers) {
    const points = divider.polyline.map((pt) => V(pt.x, pt.y, elevationMm + DIVIDER_LIFT_MM));
    const line = tag(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), materials.divider), {
      kind: "divider",
      id: divider.id,
      levelId,
    });
    line.name = `divider:${divider.id}`;
    line.renderOrder = RENDER_ORDER.floor;
    p.group.add(line);
    p.boxes.set(divider.id, new THREE.Box3().setFromPoints(points));
  }
}
