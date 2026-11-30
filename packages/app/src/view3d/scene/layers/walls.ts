import type { OpeningHole, WallBand } from "@wirepath/engine";
import * as THREE from "three";
import type { LayerContext, PartContents } from "../buildScene.ts";
import { edgesOf, M, verticalQuad } from "../geometry.ts";
import type { Materials } from "../materials.ts";
import { RENDER_ORDER } from "../materials.ts";
import { tag } from "../tags.ts";

/** A hole edge this close to the Wall's bottom, top or end is on it. */
const ON_EDGE_MM = 1;

/**
 * One part per two-face Wall (`wall:<id>`): its band extruded from bottom to top with its
 * Openings cut through, glass in windows, and an invisible box per Opening (named
 * `opening:<id>`) for picking and framing. The band object is the part's key: the engine hands
 * out the same band while the Wall, its faces, its Level and its Openings are unchanged.
 */
export function wallLayer({ model, materials, level, part }: LayerContext): void {
  for (const levelModel of model.levels)
    for (const band of levelModel.walls)
      part(level(band.levelId), `wall:${band.wallId}`, [band], (p) => buildWall(band, materials, p));
}

/** The band's own frame: x along it, y up, z across it toward the second face; origin at its start, on the floor. */
function bandFrame(band: WallBand): THREE.Matrix4 {
  const { direction: d, normal: n, origin } = band;
  return new THREE.Matrix4()
    .makeBasis(new THREE.Vector3(d.x, 0, d.y), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n.x, 0, n.y))
    .setPosition(M(origin.x), M(band.bottomMm), M(origin.y));
}

interface Rect {
  readonly from: number;
  readonly to: number;
  /** Heights above the band's bottom. */
  readonly bottom: number;
  readonly top: number;
}

/**
 * The Wall's outline in its own frame (mm along, mm up), as one shape per solid stretch: a hole
 * from floor to top splits the Wall. A hole on the floor (a door) or at the top is a notch in the
 * outline; one in the middle (a window) is a hole in the shape.
 */
export function wallShapes(lengthMm: number, heightMm: number, holes: readonly Rect[]): THREE.Shape[] {
  const v = (x: number, y: number) => new THREE.Vector2(M(x), M(y));
  const stretches: [number, number, Rect[]][] = [];
  let start = 0;
  let inside: Rect[] = [];
  for (const h of holes) {
    const full = h.bottom <= ON_EDGE_MM && h.top >= heightMm - ON_EDGE_MM;
    if (!full) {
      inside.push(h);
      continue;
    }
    stretches.push([start, h.from, inside]);
    start = h.to;
    inside = [];
  }
  stretches.push([start, lengthMm, inside]);

  const shapes: THREE.Shape[] = [];
  for (const [a, b, rects] of stretches) {
    if (b - a < ON_EDGE_MM) continue;
    // Keep a sliver of Wall at the stretch ends so the outline never doubles back on itself.
    const clip = (h: Rect): Rect => ({
      ...h,
      from: Math.max(h.from, a + ON_EDGE_MM),
      to: Math.min(h.to, b - ON_EDGE_MM),
    });
    const inStretch = rects.map(clip).filter((h) => h.to - h.from >= ON_EDGE_MM);
    const onFloor = inStretch.filter((h) => h.bottom <= ON_EDGE_MM);
    const atTop = inStretch.filter((h) => h.bottom > ON_EDGE_MM && h.top >= heightMm - ON_EDGE_MM);
    const middle = inStretch.filter((h) => h.bottom > ON_EDGE_MM && h.top < heightMm - ON_EDGE_MM);
    const outline = [v(a, 0)];
    for (const h of onFloor) outline.push(v(h.from, 0), v(h.from, h.top), v(h.to, h.top), v(h.to, 0));
    outline.push(v(b, 0), v(b, heightMm));
    for (const h of [...atTop].reverse())
      outline.push(v(h.to, heightMm), v(h.to, h.bottom), v(h.from, h.bottom), v(h.from, heightMm));
    outline.push(v(a, heightMm));
    const shape = new THREE.Shape(outline);
    for (const h of middle)
      shape.holes.push(
        new THREE.Path([v(h.from, h.bottom), v(h.to, h.bottom), v(h.to, h.top), v(h.from, h.top)]),
      );
    shapes.push(shape);
  }
  return shapes;
}

function buildWall(band: WallBand, materials: Materials, p: PartContents): void {
  const frame = bandFrame(band);
  const height = band.topMm - band.bottomMm;
  const rects = band.holes.map((h) => ({
    from: h.fromMm,
    to: h.toMm,
    bottom: h.bottomMm - band.bottomMm,
    top: h.topMm - band.bottomMm,
  }));
  const geometry = new THREE.ExtrudeGeometry(wallShapes(band.lengthMm, height, rects), {
    depth: M(band.thicknessMm),
    bevelEnabled: false,
  });
  geometry.applyMatrix4(frame);
  const wallTag = { kind: "wall", id: band.wallId, levelId: band.levelId } as const;
  const fill = tag(new THREE.Mesh(geometry, materials.wallFill), wallTag);
  fill.renderOrder = RENDER_ORDER.wall;
  const edges = new THREE.LineSegments(edgesOf(geometry), materials.wallEdge);
  p.group.add(fill, edges);
  p.pickables.push(fill);
  geometry.computeBoundingBox();
  p.boxes.set(band.wallId, geometry.boundingBox!.clone());
  for (const hole of band.holes) buildOpening(band, hole, frame, materials, p);
}

function buildOpening(
  band: WallBand,
  hole: OpeningHole,
  frame: THREE.Matrix4,
  materials: Materials,
  p: PartContents,
) {
  const openingTag = { kind: "opening", id: hole.openingId, levelId: band.levelId } as const;
  // An invisible box through the Wall, a little thicker than it, where the hole is.
  const box = new THREE.BoxGeometry(
    M(hole.toMm - hole.fromMm),
    M(hole.topMm - hole.bottomMm),
    M(band.thicknessMm + 20),
  );
  box.translate(
    M((hole.fromMm + hole.toMm) / 2),
    M((hole.bottomMm + hole.topMm) / 2 - band.bottomMm),
    M(band.thicknessMm / 2),
  );
  box.applyMatrix4(frame);
  const pick = tag(new THREE.Mesh(box, materials.pick), openingTag);
  pick.name = `opening:${hole.openingId}`;
  p.group.add(pick);
  p.pickables.push(pick);
  box.computeBoundingBox();
  p.boxes.set(hole.openingId, box.boundingBox!.clone());
  if (hole.glass === null) return;
  const { a, b, bottomMm, topMm } = hole.glass;
  const pane = tag(new THREE.Mesh(verticalQuad(a, b, bottomMm, topMm), materials.glass), {
    kind: "glass",
    id: hole.openingId,
    levelId: band.levelId,
  });
  pane.name = `glass:${hole.openingId}`;
  pane.renderOrder = RENDER_ORDER.glass;
  p.group.add(pane);
}
