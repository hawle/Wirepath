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

/** Pick boxes of a Room divider are this wide and this tall (mm), centred on the line. */
const DIVIDER_PICK_WIDTH_MM = 200;
const DIVIDER_PICK_HEIGHT_MM = 100;

/** An invisible box along one divider segment, or null for a zero-length one. */
function dividerPick(
  a: { x: number; y: number },
  b: { x: number; y: number },
  elevationMm: number,
  materials: LayerContext["materials"],
): THREE.Mesh | null {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1) return null;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(M(length), M(DIVIDER_PICK_HEIGHT_MM), M(DIVIDER_PICK_WIDTH_MM)),
    materials.pick,
  );
  mesh.position.copy(V((a.x + b.x) / 2, (a.y + b.y) / 2, elevationMm + DIVIDER_LIFT_MM));
  mesh.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
  mesh.updateMatrixWorld(true);
  return mesh;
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
        p.pickables.push(floor);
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
        // The line itself can't be hit: an invisible box along each segment takes the click.
        for (let i = 0; i + 1 < divider.polyline.length; i++) {
          const pick = dividerPick(divider.polyline[i]!, divider.polyline[i + 1]!, elevationMm, materials);
          if (pick === null) continue;
          tag(pick, { kind: "divider", id: divider.id, levelId });
          pick.name = `divider-pick:${divider.id}:${i}`;
          p.group.add(pick);
          p.pickables.push(pick);
        }
      }
    });
  }
}
