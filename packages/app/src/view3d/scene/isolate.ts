import type { Plan } from "@wirepath/engine";
import * as THREE from "three";
import type { SceneBuild } from "./buildScene.ts";
import { tagOf, type Tag } from "./tags.ts";

/*
 * Isolate a room in 3D: everything outside the room fades, per object. What stays: the room's
 * floor, its devices, the Walls with a face on the room's outline (with their Openings), the Room
 * dividers on that outline, the slab of the room's Level and the ground. Everything else, the roof
 * and the other Levels included, fades. A Wall shared with the next room stays whole.
 */

type Seg = readonly [{ x: number; y: number }, { x: number; y: number }];

/** A face lies on an outline edge when it runs along it (within this, mm) for at least `MIN_RUN`. */
const ON_LINE_MM = 20;
const MIN_RUN_MM = 50;

/** Faded materials are see-through copies at this share of the original's opacity, at most `MAX`. */
const FADE = 0.25;
const MAX_FADED_OPACITY = 0.15;

function runsAlong([a, b]: Seg, [p, q]: Seg): boolean {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return false;
  const off = (v: { x: number; y: number }) => Math.abs(((v.x - p.x) * dy - (v.y - p.y) * dx) / length);
  if (off(a) > ON_LINE_MM || off(b) > ON_LINE_MM) return false;
  const along = (v: { x: number; y: number }) => ((v.x - p.x) * dx + (v.y - p.y) * dy) / length;
  const [s, e] = [along(a), along(b)].sort((m, n) => m - n) as [number, number];
  return Math.min(e, length) - Math.max(s, 0) >= MIN_RUN_MM;
}

const edgesOf = (ring: readonly { x: number; y: number }[]): Seg[] =>
  ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const);

/** Decides, per tagged object, whether it belongs to the isolated room. */
function keeper(plan: Plan, spaceId: string): ((tag: Tag) => boolean) | null {
  const room = plan.spaces.find((s) => s.id === spaceId);
  if (room === undefined || room.kind === "outdoor") return null;
  const outline = [room.polygon.outline, ...room.polygon.holes].flatMap(edgesOf);
  const onOutline = (seg: Seg) => outline.some((edge) => runsAlong(seg, edge));
  const faces = new Map(plan.wallFaces.map((f) => [f.id, f]));
  const keptWalls = new Set(
    plan.walls
      .filter((w) =>
        w.faceIds.some((id) => {
          const f = faces.get(id);
          return f !== undefined && f.levelId === room.levelId && onOutline([f.a, f.b]);
        }),
      )
      .map((w) => w.id),
  );
  const keptDividers = new Set(
    plan.roomDividers
      .filter((d) => d.levelId === room.levelId && edgesOf(d.polyline).slice(0, -1).some(onOutline))
      .map((d) => d.id),
  );
  const devices = new Set(plan.devices.filter((d) => d.spaceId === spaceId).map((d) => d.id));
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
        return keptWalls.has(tag.id);
      case "divider":
        return keptDividers.has(tag.id);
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
      clear();
      const keep = keeper(plan, spaceId);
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
    },
  };
}
