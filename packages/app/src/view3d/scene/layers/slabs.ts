import { roomsNotEnclosed, type LevelModel } from "@wirepath/engine";
import * as THREE from "three";
import type { LayerContext, PartContents } from "../buildScene.ts";
import { levelObjects } from "../byLevel.ts";
import { edgesOf, prismGeometry } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { RENDER_ORDER } from "../materials.ts";
import { tag } from "../tags.ts";
import { buildRooms } from "./rooms.ts";

/**
 * One part per Level, its base (`base:<levelId>`): the floor slab, the room floors and the Room
 * dividers. The slab is one prism per footprint ring (the rings overlap; that is fine); the ground
 * Level's is opaque, the ones above it see-through with edge lines.
 *
 * The part reads the Level and the one below it (whose ceiling the slab starts at), and the
 * Level's Wall faces, Walls, Spaces and Room dividers: an edit on another Level, or one that moves
 * a device, leaves it alone.
 */
export function slabLayer({ model, plan, materials, level, part }: LayerContext): void {
  let open: ReadonlySet<string> | null = null;
  const levels = new Map(plan.levels.map((l) => [l.id, l]));
  for (const [index, levelModel] of model.levels.entries()) {
    const { levelId } = levelModel;
    const below = index === 0 ? null : levels.get(model.levels[index - 1]!.levelId);
    const own = levelObjects(plan, levelId);
    const key = [levels.get(levelId), below, ...own.faces, ...own.walls, ...own.spaces, ...own.dividers];
    part(level(levelId), `base:${levelId}`, key, (p) => {
      buildSlab(levelModel, index === 0, materials, p);
      // Which rooms are enclosed: worked out only when a base is built again.
      open ??= new Set(roomsNotEnclosed(plan));
      const rooms = own.spaces.filter((s) => s.kind === "room" && !open!.has(s.id));
      buildRooms(rooms, own.dividers, levelModel, materials, p);
    });
  }
}

function buildSlab(levelModel: LevelModel, ground: boolean, materials: Materials, p: PartContents): void {
  const { slab, levelId } = levelModel;
  if (slab === null) return;
  const group = tag(new THREE.Group(), { kind: "slab", id: levelId, levelId });
  group.name = `slab:${levelId}`;
  for (const ring of slab.rings) {
    const geometry = prismGeometry(ring, slab.bottomMm, slab.topMm);
    const fill = new THREE.Mesh(geometry, ground ? materials.groundSlab : materials.upperSlab);
    tag(fill, { kind: "slab", id: levelId, levelId });
    if (!ground) fill.renderOrder = RENDER_ORDER.slab;
    group.add(fill);
    if (!ground) group.add(new THREE.LineSegments(edgesOf(geometry), materials.slabEdge));
  }
  p.group.add(group);
  p.boxes.set(levelId, new THREE.Box3().setFromObject(group));
}
