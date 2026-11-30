import { roomsNotEnclosed, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import type { LayerContext } from "../buildScene.ts";
import { M, V } from "../geometry.ts";
import { RENDER_ORDER } from "../materials.ts";
import { tag } from "../tags.ts";

type Region = Extract<Plan["spaces"][number], { kind: "room" | "attic" }>["polygon"];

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
 * Per Level (`rooms:<levelId>`): a floor for each enclosed room, in the 2D room colour (no labels,
 * no Room-type tint; rooms that aren't enclosed have none), and a thin line for each Room divider.
 */
export function roomLayer({ plan, model, materials, level, part }: LayerContext): void {
  const open = new Set(roomsNotEnclosed(plan));
  for (const levelModel of model.levels) {
    const { levelId, elevationMm } = levelModel;
    const rooms = plan.spaces.filter((s) => s.levelId === levelId && s.kind === "room" && !open.has(s.id));
    const dividers = plan.roomDividers.filter((d) => d.levelId === levelId);
    if (rooms.length === 0 && dividers.length === 0) continue;
    part(level(levelId), `rooms:${levelId}`, [rooms, dividers, levelModel], (p) => {
      for (const room of rooms) {
        if (room.kind === "outdoor") continue;
        const floor = tag(
          new THREE.Mesh(floorGeometry(room.polygon, elevationMm + FLOOR_LIFT_MM), materials.roomFloor),
          {
            kind: "room",
            id: room.id,
            levelId,
          },
        );
        floor.name = `room:${room.id}`;
        floor.renderOrder = RENDER_ORDER.floor;
        p.group.add(floor);
        p.boxes.set(room.id, new THREE.Box3().setFromObject(floor));
      }
      for (const divider of dividers) {
        const points = divider.polyline.map((pt) => V(pt.x, pt.y, elevationMm + DIVIDER_LIFT_MM));
        const line = tag(
          new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), materials.divider),
          {
            kind: "divider",
            id: divider.id,
            levelId,
          },
        );
        line.name = `divider:${divider.id}`;
        line.renderOrder = RENDER_ORDER.floor;
        p.group.add(line);
        p.boxes.set(divider.id, new THREE.Box3().setFromPoints(points));
      }
    });
  }
}
