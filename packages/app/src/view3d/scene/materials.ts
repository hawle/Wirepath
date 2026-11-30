import * as THREE from "three";
import type { Palette } from "./palette.ts";

/*
 * Materials, shared by every part of a scene and made once per palette. See-through materials
 * never write depth: three.js sorts transparent objects per object, not per triangle, so with
 * depth writes a nearer Wall would punch holes in the ones behind it. Fixed `RENDER_ORDER` layers
 * keep the draw order stable instead.
 */

/** Draw order of the see-through layers (opaque things draw first regardless). */
export const RENDER_ORDER = {
  wall: 1,
  slab: 2,
  floor: 2.5,
  glass: 3,
  /** Later slices: room floors, attic areas, roof, selection highlights. */
} as const;

export function lineMaterial(color: THREE.Color, opacity: number): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
}

/** A faint see-through fill, both sides. */
export function fillMaterial(color: THREE.Color, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export interface Materials {
  readonly palette: Palette;
  readonly wallFill: THREE.Material;
  readonly wallEdge: THREE.LineBasicMaterial;
  /** The ground Level's slab: opaque. */
  readonly groundSlab: THREE.Material;
  /** Slabs above the ground: see-through. */
  readonly upperSlab: THREE.Material;
  readonly slabEdge: THREE.LineBasicMaterial;
  readonly glass: THREE.Material;
  /** Room floors: the 2D room colour. */
  readonly roomFloor: THREE.Material;
  /** Room dividers: a line on the floor. */
  readonly divider: THREE.LineBasicMaterial;
  /** The plain faces of a device box. */
  readonly deviceBody: THREE.Material;
  readonly ground: THREE.Material;
  /** For invisible pick boxes (Openings now; dividers later). */
  readonly pick: THREE.Material;
}

function make(palette: Palette): Materials {
  return {
    palette,
    wallFill: fillMaterial(palette.wall, 0.07),
    wallEdge: lineMaterial(palette.wall, 0.42),
    groundSlab: new THREE.MeshLambertMaterial({ color: palette.slab }),
    upperSlab: fillMaterial(palette.ceiling, 0.16),
    slabEdge: lineMaterial(palette.wall, 0.3),
    glass: fillMaterial(palette.glass, 0.16),
    roomFloor: new THREE.MeshBasicMaterial({ color: palette.room, side: THREE.DoubleSide }),
    divider: lineMaterial(palette.wall, 0.85),
    deviceBody: new THREE.MeshBasicMaterial({ color: palette.device }),
    ground: new THREE.MeshLambertMaterial({ color: palette.paper.clone().lerp(palette.slab, 0.35) }),
    pick: new THREE.MeshBasicMaterial({ visible: false }),
  };
}

const byPalette = new WeakMap<Palette, Materials>();

/** The materials of a palette: the same objects for the same palette. */
export function materialsFor(palette: Palette): Materials {
  let materials = byPalette.get(palette);
  if (materials === undefined) byPalette.set(palette, (materials = make(palette)));
  return materials;
}
