import { roomBoundary, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import type { SceneBuild } from "./buildScene.ts";
import { tagOf, type Tag } from "./tags.ts";

/*
 * Isolate a room in 3D: everything outside the room fades, per object. What stays: the room's
 * floor, its devices, the Walls and Room dividers that bound it (the engine's `roomBoundary`; a
 * Wall keeps its Openings), the slab of the room's Level and the ground. Everything else, the roof
 * and the other Levels included, fades. Cables stay when an end is in the room (a device or a box
 * there), with their Drill points; the room's boxes stay.
 */

/** Faded materials are see-through copies at this share of the original's opacity, at most `MAX`. */
const FADE = 0.25;
const MAX_FADED_OPACITY = 0.15;

/** Decides, per tagged object, whether it belongs to the isolated room. */
function keeper(plan: Plan, spaceId: string): ((tag: Tag) => boolean) | null {
  const room = plan.spaces.find((s) => s.id === spaceId);
  if (room === undefined || room.kind === "outdoor") return null;
  const { wallIds, dividerIds } = roomBoundary(plan, spaceId);
  const devices = new Set(plan.devices.filter((d) => d.spaceId === spaceId).map((d) => d.id));
  const boxes = new Set(plan.boxes.filter((b) => b.spaceId === spaceId).map((b) => b.id));
  // A cable stays when one of its ends is in the room (a device or a box there).
  const cables = new Set(
    plan.cables
      .filter((c) => devices.has(c.from) || devices.has(c.to) || boxes.has(c.from) || boxes.has(c.to))
      .map((c) => c.id),
  );
  return (tag) => {
    switch (tag.kind) {
      case "ground":
        return true;
      case "slab":
        return tag.levelId === room.levelId;
      case "room":
        return tag.id === spaceId;
      case "device":
        return devices.has(tag.id);
      case "wall":
        return wallIds.has(tag.id);
      case "divider":
        return dividerIds.has(tag.id);
      case "box":
        return boxes.has(tag.id);
      case "cable":
        return cables.has(tag.id);
      case "drill":
      case "crossing":
        return (tag.cableIds ?? []).some((id) => cables.has(id));
      default:
        return false;
    }
  };
}

/**
 * Isolate's Supply path (#187): the Routes layer's own fade (`routePickView`) dims the other cables,
 * boxes and Drill points, so here every route object stays as it is, and the rest fades except the
 * ground and the devices at the path's ends.
 */
function supplyKeeper(plan: Plan, cableIds: readonly string[]): (tag: Tag) => boolean {
  const ends = new Set(plan.cables.filter((c) => cableIds.includes(c.id)).flatMap((c) => [c.from, c.to]));
  return (tag) => {
    switch (tag.kind) {
      case "ground":
      case "cable":
      case "drill":
      case "crossing":
      case "box":
        return true;
      case "device":
        return ends.has(tag.id);
      default:
        return false;
    }
  };
}

/** What a part stands for when an object in it has no tag of its own (a Wall's edge lines). */
function partTag(partId: string): Tag | undefined {
  const [kind, id] = partId.split(":") as [string, string | undefined];
  if (kind === "wall" && id !== undefined) return { kind: "wall", id, levelId: null };
  if (kind === "part-device" && id !== undefined) return { kind: "device", id, levelId: null };
  if (kind === "base" && id !== undefined) return { kind: "slab", id, levelId: id };
  if (kind === "ground") return { kind: "ground", id: "ground", levelId: null };
  return undefined;
}

const fadedCopies = new WeakMap<THREE.Material, THREE.Material>();

function fadedOf(material: THREE.Material): THREE.Material {
  let copy = fadedCopies.get(material);
  if (copy === undefined) {
    copy = material.clone();
    copy.transparent = true;
    copy.depthWrite = false;
    copy.opacity = Math.min(material.opacity * FADE, MAX_FADED_OPACITY);
    copy.userData = { ...material.userData, isolateFaded: true };
    fadedCopies.set(material, copy);
  }
  return copy;
}

type Drawn = THREE.Mesh | THREE.Line;

export interface IsolateFade {
  /**
   * Fade everything in the build outside the room, putting back whatever an earlier call faded.
   * Returns the box to frame (the room, its Walls and devices), or null when the room is gone.
   */
  apply(build: SceneBuild, plan: Plan, spaceId: string): THREE.Box3 | null;
  /** The same for one device's Supply path (its cables, in order): frames the path. */
  applySupply(build: SceneBuild, plan: Plan, cableIds: readonly string[]): THREE.Box3 | null;
  /** Put every faded material back. */
  clear(): void;
}

/**
 * Isolate's fade on the scene. It swaps materials on the build's own objects (the faded copies are
 * shared and made once per material) and remembers the originals, so a rebuilt scene, a new room
 * or the end of Isolate puts them back. The Routes ticket fades its cables the same way.
 */
export function createIsolateFade(): IsolateFade {
  const originals = new Map<Drawn, THREE.Material | THREE.Material[]>();
  const clear = () => {
    for (const [object, material] of originals) object.material = material;
    originals.clear();
  };
  return {
    clear,
    apply(build, plan, spaceId) {
      return fadeBy(build, keeper(plan, spaceId));
    },
    applySupply(build, plan, cableIds) {
      return fadeBy(build, supplyKeeper(plan, cableIds), new Set(cableIds));
    },
  };

  function fadeBy(
    build: SceneBuild,
    keep: ((tag: Tag) => boolean) | null,
    frameCables?: ReadonlySet<string>,
  ): THREE.Box3 | null {
    clear();
    if (keep === null) return null;
    const box = new THREE.Box3();
    let top = -Infinity;
    for (const part of build.parts.values()) {
      const fallback = partTag(part.id);
      const visit = (object: THREE.Object3D, inherited: Tag | undefined) => {
        // An Opening (and its glass) goes with its Wall.
        const own = tagOf(object);
        const tag =
          own === undefined || own.kind === "opening" || own.kind === "glass" ? (inherited ?? own) : own;
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          if (tag === undefined || !keep(tag)) {
            const material = object.material as THREE.Material | THREE.Material[];
            originals.set(object, material);
            object.material = Array.isArray(material) ? material.map(fadedOf) : fadedOf(material);
          } else if (frameCables !== undefined) {
            // A Supply path frames its devices and cables.
            if (tag.kind === "device" || (tag.kind === "cable" && frameCables.has(tag.id))) {
              const own = build.boxes.get(tag.id);
              if (own !== undefined) box.union(own);
            }
          } else if (tag.kind === "room" || tag.kind === "device") {
            const own = build.boxes.get(tag.id);
            if (own !== undefined) box.union(own);
          } else if (tag.kind === "wall") {
            // A Wall can run on past the room: only its height counts.
            top = Math.max(top, build.boxes.get(tag.id)?.max.y ?? top);
          }
        }
        for (const child of object.children) visit(child, tag);
      };
      visit(part.group, fallback);
    }
    if (box.isEmpty()) return null;
    box.max.y = Math.max(box.max.y, top);
    return box;
  }
}
