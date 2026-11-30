/*
 * PROTOTYPE (throwaway, branch prototype/3d-view): turns the Plan into three.js objects for the
 * 3D view, following the map's decisions (Building geometry, Roof and attic, Devices/Rooms/Warnings,
 * Seeing inside). The real thing is an engine `buildingModel(plan)` plus a thin mesh layer.
 * Units: plan mm -> three metres; plan x -> three x, plan y -> three z, height -> three y.
 */
import {
  buildingFootprint,
  distanceAlongFace,
  headroomAt,
  inBuilding,
  openingEnds,
  outerWallFaceIds,
  pointAlongFace,
  deviceFacing,
  type Plan,
} from "@wirepath/engine";

function pointInRing(p: { x: number; y: number }, ring: readonly { x: number; y: number }[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function segDist(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
import * as THREE from "three";
import type { SelectionItem } from "../session/selection.ts";

type Pt = { x: number; y: number };
type Face = Plan["wallFaces"][number];
type Level = Plan["levels"][number];

export const M = (mm: number) => mm / 1000;
export const V = (x: number, y: number, h: number) => new THREE.Vector3(M(x), M(h), M(y));

/** What a pickable mesh stands for. */
export interface Pick {
  readonly item: SelectionItem;
  readonly rank: number; // smaller kind wins: devices 0 > openings 1 > dividers/areas 2 > walls 3 > rooms 4
  readonly label: string;
  readonly levelId: string;
}

export interface Palette {
  paper: THREE.Color;
  slab: THREE.Color;
  wall: THREE.Color;
  room: THREE.Color;
  device: THREE.Color;
  accent: THREE.Color;
  warn: THREE.Color;
  trunk: THREE.Color;
  avoid: THREE.Color;
  keepout: THREE.Color;
  ceiling: THREE.Color;
  glass: THREE.Color;
}

export interface Built {
  readonly root: THREE.Group;
  /** One group per Level (walls, floors, devices), plus the roof group of the top Level. */
  readonly levels: Map<string, THREE.Group>;
  readonly roofs: Map<string, THREE.Group>;
  readonly pickables: THREE.Object3D[];
  /** Where each selectable object is, for framing and Warning markers. */
  readonly boxes: Map<string, THREE.Box3>;
  readonly bounds: THREE.Box3;
  readonly steepLevels: string[];
}

const DEVICE_SIZE: Record<string, [number, number, number]> = {
  socket: [80, 80, 40],
  switch: [80, 80, 40],
  lightCeiling: [300, 100, 300],
  lightWall: [200, 200, 100],
  board: [600, 900, 150],
  appliance: [600, 600, 600],
};

const ROOF_CUTOFF_MM = 10_000;
const ROOF_CELL_MM = 150;

const sorted = (plan: Plan) => [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);

function lineMat(color: THREE.Color, opacity: number) {
  return new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
}
function fillMat(color: THREE.Color, opacity: number) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
    side: THREE.DoubleSide,
  });
}

/** A ring as a THREE.Shape in plan mm -> metres (shape x = plan x, shape y = -plan y, rotated later). */
function shapeOf(ring: readonly Pt[], holes: readonly (readonly Pt[])[] = []): THREE.Shape {
  const s = new THREE.Shape(ring.map((p) => new THREE.Vector2(M(p.x), -M(p.y))));
  for (const h of holes) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(M(p.x), -M(p.y)))));
  return s;
}

/** A flat polygon (with holes) at a height, as a horizontal mesh. */
function flat(ring: readonly Pt[], holes: readonly (readonly Pt[])[], hMm: number, mat: THREE.Material) {
  const geo = new THREE.ShapeGeometry(shapeOf(ring, holes));
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = M(hMm);
  return mesh;
}

/** A prism over a ring from bottom to top (mm). */
function prism(ring: readonly Pt[], bottomMm: number, topMm: number, mat: THREE.Material) {
  const geo = new THREE.ExtrudeGeometry(shapeOf(ring), { depth: M(topMm - bottomMm), bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = M(bottomMm);
  return mesh;
}


function faceLen(f: Face) {
  return Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y);
}

function symbolTexture(letter: string, fg: THREE.Color, bg: THREE.Color): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = `#${bg.getHexString()}`;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = `#${fg.getHexString()}`;
  g.lineWidth = 4;
  g.strokeRect(4, 4, 56, 56);
  g.fillStyle = `#${fg.getHexString()}`;
  g.font = "600 30px Geologica, system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(letter, 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------- PROTOTYPE (perf ticket): materials shared per palette, parts cached by input reference ---------- */

function materialsFor(pal: Palette) {
  const wallFill = fillMat(pal.wall, 0.07);
  const wallEdge = lineMat(pal.wall, 0.42);
  const slabMat = new THREE.MeshLambertMaterial({ color: pal.slab });
  const upperSlab = fillMat(pal.ceiling, 0.16);
  const slabEdge = lineMat(pal.wall, 0.3);
  const symbolCache = new Map<string, THREE.Material>();
  return {
    wallFill,
    wallEdge,
    slabMat,
    upperSlab,
    slabEdge,
    roomMat: new THREE.MeshLambertMaterial({ color: pal.room, side: THREE.DoubleSide }),
    glassMat: fillMat(pal.glass, 0.16),
    dividerMat: lineMat(pal.wall, 0.8),
    pickMat: new THREE.MeshBasicMaterial({ visible: false }),
    roofFill: fillMat(pal.ceiling, 0.14),
    roofEdge: lineMat(pal.wall, 0.35),
    shellFill: fillMat(pal.ceiling, 0.1),
    deviceMat: new THREE.MeshLambertMaterial({ color: pal.device }),
    groundMat: new THREE.MeshLambertMaterial({ color: pal.paper.clone().lerp(pal.slab, 0.35) }),
    area: {
      trunk: [fillMat(pal.trunk, 0.3), lineMat(pal.trunk, 0.9)] as const,
      avoid: [fillMat(pal.avoid, 0.3), lineMat(pal.avoid, 0.9)] as const,
      "keep-out": [fillMat(pal.keepout, 0.3), lineMat(pal.keepout, 0.9)] as const,
    },
    symbolMat(letter: string) {
      let m = symbolCache.get(letter);
      if (!m) {
        m = new THREE.MeshLambertMaterial({ map: symbolTexture(letter, pal.paper, pal.device) });
        symbolCache.set(letter, m);
      }
      return m;
    },
    seeThroughPrism(ring: readonly Pt[], b: number, t: number) {
      const m = prism(ring, b, t, upperSlab);
      m.renderOrder = 2;
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), slabEdge);
      e.position.copy(m.position);
      const grp = new THREE.Group();
      grp.add(m, e);
      return grp;
    },
  };
}
type Mats = ReturnType<typeof materialsFor>;
const matsByPalette = new WeakMap<Palette, Mats>();
const matsOf = (pal: Palette) => {
  let m = matsByPalette.get(pal);
  if (!m) matsByPalette.set(pal, (m = materialsFor(pal)));
  return m;
};

/** One cached piece of the scene: its objects, what can be picked in it, where its objects are. */
interface Part {
  readonly key: readonly unknown[];
  readonly group: THREE.Group;
  readonly pickables: THREE.Object3D[];
  readonly boxes: Map<string, THREE.Box3>;
  readonly steep?: boolean;
}

/** Timings of the last build (ms), and how many parts were built vs reused. */
export interface BuildStats {
  total: number;
  phases: Record<string, number>;
  built: number;
  reused: number;
  objects: number;
}
export const lastBuild: BuildStats = { total: 0, phases: {}, built: 0, reused: 0, objects: 0 };

/** Parts from the previous build, by part id; pass the same cache each time to reuse them. */
export type SceneCache = Map<string, Part>;

const sameKey = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    geo?.dispose();
  });
}

/**
 * Build the scene. Without a cache every part is built again (the "full" strategy); with one, a
 * part is reused when every input it reads is the same object as last time (the Plan shares
 * unchanged objects between edits), and parts that are gone are disposed.
 */
export function buildScene(plan: Plan, pal: Palette, cache?: SceneCache, holdRoof = false): Built {
  const t0 = performance.now();
  const phases: Record<string, number> = {};
  let builtN = 0;
  let reusedN = 0;
  const mats = matsOf(pal);
  const seen = new Set<string>();
  const part = (phase: string, id: string, key: readonly unknown[], make: (p: Omit<Part, "key">) => boolean | void): Part => {
    seen.add(id);
    const old = cache?.get(id);
    if (old && (sameKey(old.key, key) || (holdRoof && phase === "roof"))) {
      reusedN++;
      return old;
    }
    const t = performance.now();
    const p = { group: new THREE.Group(), pickables: [] as THREE.Object3D[], boxes: new Map<string, THREE.Box3>() };
    const steep = make(p) === true;
    const made: Part = { key, ...p, steep };
    if (old) disposeGroup(old.group);
    cache?.set(id, made);
    builtN++;
    phases[phase] = (phases[phase] ?? 0) + performance.now() - t;
    return made;
  };

  const root = new THREE.Group();
  const levelsG = new Map<string, THREE.Group>();
  const roofs = new Map<string, THREE.Group>();
  const pickables: THREE.Object3D[] = [];
  const boxes = new Map<string, THREE.Box3>();
  const steepLevels: string[] = [];
  const add = (g: THREE.Group, p: Part) => {
    g.add(p.group);
    for (const o of p.pickables) pickables.push(o);
    for (const [k, b] of p.boxes) boxes.set(k, b);
  };

  const tIndex = performance.now();
  const faces = new Map(plan.wallFaces.map((f) => [f.id, f]));
  const levels = sorted(plan);
  const top = levels.at(-1);
  const spaceById = new Map(plan.spaces.map((s) => [s.id, s]));
  const catalogDevice = new Map(plan.catalog.deviceTypes.map((d) => [d.id, d]));
  const catalogOpening = new Map(plan.catalog.openingTypes.map((d) => [d.id, d]));
  const levelById = new Map(plan.levels.map((l) => [l.id, l]));
  const byLevel = <T extends { levelId: string }>(xs: readonly T[]) => {
    const m = new Map<string, T[]>();
    for (const x of xs) (m.get(x.levelId) ?? m.set(x.levelId, []).get(x.levelId)!).push(x);
    return m;
  };
  const facesOf = byLevel(plan.wallFaces);
  const spacesOf = byLevel(plan.spaces);
  const dividersOf = byLevel(plan.roomDividers);
  const areasOf = byLevel(plan.atticAreas);
  const openingsOnFace = new Map<string, Plan["openings"][number][]>();
  for (const o of plan.openings) (openingsOnFace.get(o.wallFaceId) ?? openingsOnFace.set(o.wallFaceId, []).get(o.wallFaceId)!).push(o);
  phases.index = performance.now() - tIndex;

  for (const [i, level] of levels.entries()) {
    const g = new THREE.Group();
    g.name = level.name;
    levelsG.set(level.id, g);
    root.add(g);
    const below = levels[i - 1];
    const lf = facesOf.get(level.id) ?? [];
    const ls = spacesOf.get(level.id) ?? [];
    const ld = dividersOf.get(level.id) ?? [];
    add(g, part("levelBase", `level:${level.id}`, [level, below, plan.walls, ...lf, ...ls, ...ld], (p) =>
      buildLevelBase(plan, level, below, ls, ld, mats, p),
    ));
  }

  for (const wall of plan.walls) {
    if (wall.faceIds.length !== 2) continue; // unpaired faces are not drawn in 3D
    const first = faces.get(wall.faceIds[0]);
    const second = faces.get(wall.faceIds[1]!);
    const level = first && levelById.get(first.levelId);
    const g = level && levelsG.get(level.id);
    if (!first || !second || !level || !g) continue;
    const ops = [...(openingsOnFace.get(first.id) ?? []), ...(openingsOnFace.get(second.id) ?? [])];
    add(g, part("walls", `wall:${wall.id}`, [wall, first, second, level, ...ops], (p) =>
      buildWall(wall, first, second, level, ops, faces, catalogOpening, mats, p),
    ));
  }

  for (const d of plan.devices) {
    const space = spaceById.get(d.spaceId);
    const level = space && levelById.get(space.levelId);
    const face = d.mount !== "ceiling" ? faces.get(d.wallFaceId) : undefined;
    const faceLevel = face ? levelById.get(face.levelId) : undefined;
    const lvl = faceLevel ?? level;
    if (!lvl) continue;
    if (d.mount !== "ceiling" && !face) continue;
    const type = catalogDevice.get(d.type);
    // deviceFacing reads the rooms beside the face (wall mount) or the building outline (outdoor).
    const facingInputs = d.mount === "ceiling" ? [] : d.mount === "wall" ? (spacesOf.get(lvl.id) ?? []) : [plan.walls];
    add(levelsG.get(lvl.id)!, part("devices", `device:${d.id}`, [d, face, space, lvl, type, ...facingInputs], (p) =>
      buildDevice(plan, d, type, face, lvl, space?.name ?? "", mats, p),
    ));
  }

  if (top !== undefined) {
    const tg = levelsG.get(top.id)!;
    const tf = facesOf.get(top.id) ?? [];
    const roofPart = part("roof", `roof:${top.id}`, [top, plan.walls, plan.spaces, ...tf], (p) => {
      const ceiling = top.elevationMm + top.ceilingHeightMm;
      const plane = top.elevationMm + top.atticCablePlaneMm;
      const footprint = buildingFootprint(plan, top.id);
      if (plane > ceiling) for (const ring of footprint) p.group.add(mats.seeThroughPrism(ring, ceiling, plane));
      const roofG = new THREE.Group();
      roofG.name = "roof";
      p.group.add(roofG);
      const steep: string[] = [];
      if (top.roof !== undefined) buildRoof(plan, top, plane, footprint, roofG, mats.roofFill, mats.roofEdge, mats.shellFill, faces, steep);
      return steep.length > 0;
    });
    add(tg, roofPart);
    roofs.set(top.id, roofPart.group.getObjectByName("roof") as THREE.Group);
    if (roofPart.steep) steepLevels.push(top.id);
    const la = areasOf.get(top.id) ?? [];
    add(tg, part("areas", `areas:${top.id}`, [top, ...la], (p) => buildAreas(top, la, mats, p)));
  }

  const tB = performance.now();
  const bounds = new THREE.Box3();
  for (const b of boxes.values()) bounds.union(b);
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 3, 5));
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const span = Math.round(Math.max(size.x, size.z) * 3 + 20);
  const cx = Math.round(center.x);
  const cz = Math.round(center.z);
  const ground = part("ground", "ground", [span, cx, cz], (p) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(span, span), mats.groundMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, M(-205), cz);
    p.group.add(m);
  });
  root.add(ground.group);
  phases.bounds = performance.now() - tB;

  if (cache) for (const [id, p] of cache) if (!seen.has(id)) (disposeGroup(p.group), cache.delete(id));
  let objects = 0;
  root.traverse(() => objects++);
  Object.assign(lastBuild, { total: performance.now() - t0, phases, built: builtN, reused: reusedN, objects });
  return { root, levels: levelsG, roofs, pickables, boxes, bounds, steepLevels };
}

type PartOut = Omit<Part, "key">;
const tagIn = (p: PartOut, obj: THREE.Object3D, pick: Pick) => {
  obj.userData.pick = pick;
  p.pickables.push(obj);
};

function buildLevelBase(
  plan: Plan,
  level: Level,
  below: Level | undefined,
  spaces: readonly Plan["spaces"][number][],
  dividers: readonly Plan["roomDividers"][number][],
  mats: Mats,
  p: PartOut,
) {
  const g = p.group;
  const base = level.elevationMm;
  const footprint = buildingFootprint(plan, level.id);
  const slabBottom = below === undefined ? base - 200 : below.elevationMm + below.ceilingHeightMm;
  if (slabBottom < base)
    for (const ring of footprint)
      g.add(below === undefined ? prism(ring, slabBottom, base - 1, mats.slabMat) : mats.seeThroughPrism(ring, slabBottom, base - 1));
  for (const s of spaces) {
    if (s.kind === "outdoor") continue;
    const mesh = flat(s.polygon.outline, s.polygon.holes, base + 2, mats.roomMat);
    tagIn(p, mesh, { item: { kind: "space", id: s.id }, rank: 4, label: `Room · ${s.name}`, levelId: level.id });
    g.add(mesh);
    const b = new THREE.Box3().setFromObject(mesh);
    b.max.y = M(base + level.ceilingHeightMm);
    p.boxes.set(s.id, b);
  }
  for (const d of dividers) {
    const pts = d.polyline.map((q) => V(q.x, q.y, base + 6));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mats.dividerMat));
    for (let k = 1; k < d.polyline.length; k++) {
      const a = d.polyline[k - 1]!;
      const b = d.polyline[k]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(M(len), M(30), M(160)), mats.pickMat);
      ribbon.position.copy(V((a.x + b.x) / 2, (a.y + b.y) / 2, base + 15));
      ribbon.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      tagIn(p, ribbon, { item: { kind: "divider", id: d.id }, rank: 2, label: "Room divider", levelId: level.id });
      g.add(ribbon);
    }
    p.boxes.set(d.id, new THREE.Box3().setFromPoints(pts).expandByScalar(0.3));
  }
}

function buildWall(
  wall: Plan["walls"][number],
  first: Face,
  second: Face,
  level: Level,
  openings: readonly Plan["openings"][number][],
  faces: Map<string, Face>,
  catalogOpening: Map<string, { name: string }>,
  mats: Mats,
  p: PartOut,
) {
  const g = p.group;
  const L = faceLen(first);
  const span = wall.spans[0];
  const T = wall.thicknessMm;
  const from = span.fromMm <= 600 ? 0 : span.fromMm; // like buildingFootprint: run on to the face end at corners
  const to = L - span.toMm <= 600 ? L : span.toMm;
  if (to - from < 1) return;
  const H = wall.heightMm;
  const ux = (first.b.x - first.a.x) / L;
  const uy = (first.b.y - first.a.y) / L;
  let nx = -uy;
  let ny = ux;
  const mid = pointAlongFace(second, faceLen(second) / 2);
  if ((mid.x - first.a.x) * nx + (mid.y - first.a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const shape = new THREE.Shape([
    new THREE.Vector2(M(from), 0),
    new THREE.Vector2(M(to), 0),
    new THREE.Vector2(M(to), M(H)),
    new THREE.Vector2(M(from), M(H)),
  ]);
  const holes: { s: number; e: number; sill: number; top: number; opening: Plan["openings"][number] }[] = [];
  for (const o of openings) {
    const face = faces.get(o.wallFaceId)!;
    const ends = openingEnds(face, o);
    const a = distanceAlongFace(first, ends.start);
    const b = distanceAlongFace(first, ends.end);
    const s = Math.max(from + 1, Math.min(a, b));
    const e = Math.min(to - 1, Math.max(a, b));
    if (e - s < 10) continue;
    const sill = o.kind === "door" ? 0 : o.sillMm;
    const topH = Math.min(H - 1, sill + o.heightMm);
    holes.push({ s, e, sill: Math.max(sill, o.kind === "door" ? 0 : 1), top: topH, opening: o });
  }
  const outline: THREE.Vector2[] = [new THREE.Vector2(M(from), 0)];
  for (const h of [...holes].filter((h) => h.sill === 0).sort((a, b) => a.s - b.s)) {
    outline.push(new THREE.Vector2(M(h.s), 0), new THREE.Vector2(M(h.s), M(h.top)), new THREE.Vector2(M(h.e), M(h.top)), new THREE.Vector2(M(h.e), 0));
  }
  outline.push(new THREE.Vector2(M(to), 0), new THREE.Vector2(M(to), M(H)), new THREE.Vector2(M(from), M(H)));
  const wallShape = holes.some((h) => h.sill === 0) ? new THREE.Shape(outline) : shape;
  for (const h of holes.filter((h) => h.sill > 0)) {
    wallShape.holes.push(
      new THREE.Path([
        new THREE.Vector2(M(h.s), M(h.sill)),
        new THREE.Vector2(M(h.e), M(h.sill)),
        new THREE.Vector2(M(h.e), M(h.top)),
        new THREE.Vector2(M(h.s), M(h.top)),
      ]),
    );
  }
  const geo = new THREE.ExtrudeGeometry(wallShape, { depth: M(T), bevelEnabled: false });
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(ux, 0, uy), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, ny));
  const place = (obj: THREE.Object3D) => {
    obj.applyMatrix4(basis);
    obj.position.add(V(first.a.x, first.a.y, level.elevationMm));
    return obj;
  };
  const fill = place(new THREE.Mesh(geo, mats.wallFill));
  fill.renderOrder = 1;
  const edge = place(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), mats.wallEdge));
  tagIn(p, fill, { item: { kind: "wall", id: wall.id }, rank: 3, label: `Wall · ${T} mm`, levelId: level.id });
  g.add(fill, edge);
  p.boxes.set(wall.id, new THREE.Box3().setFromObject(fill));
  for (const h of holes) {
    const o = h.opening;
    const typeName = catalogOpening.get(o.type)?.name ?? o.kind;
    const box = new THREE.Mesh(new THREE.BoxGeometry(M(h.e - h.s), M(h.top - h.sill), M(T + 20)), mats.pickMat);
    box.position.set(M((h.s + h.e) / 2), M((h.sill + h.top) / 2), M(T / 2));
    place(box);
    tagIn(p, box, { item: { kind: "opening", id: o.id }, rank: 1, label: `${o.kind === "door" ? "Door" : "Window"} · ${typeName}`, levelId: level.id });
    g.add(box);
    p.boxes.set(o.id, new THREE.Box3().setFromObject(box));
    if (o.kind === "window") {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(M(h.e - h.s), M(h.top - h.sill)), mats.glassMat);
      pane.position.set(M((h.s + h.e) / 2), M((h.sill + h.top) / 2), M(T / 2));
      place(pane);
      g.add(pane);
    }
  }
}

function buildDevice(
  plan: Plan,
  d: Plan["devices"][number],
  type: Plan["catalog"]["deviceTypes"][number] | undefined,
  face: Face | undefined,
  lvl: Level,
  room: string,
  mats: Mats,
  p: PartOut,
) {
  const kind = type?.kind ?? "socket";
  const letter = { board: "B", socket: "S", switch: "Sw", light: "L", appliance: "A" }[kind] ?? "?";
  let mesh: THREE.Mesh;
  if (d.mount === "ceiling") {
    const [w, h, dep] = DEVICE_SIZE.lightCeiling!;
    const m = mats.deviceMat;
    mesh = new THREE.Mesh(new THREE.BoxGeometry(M(w), M(h), M(dep)), [m, m, m, mats.symbolMat(letter), m, m]);
    mesh.position.copy(V(d.position.x, d.position.y, lvl.elevationMm + lvl.ceilingHeightMm - h / 2));
  } else {
    const size = kind === "light" ? DEVICE_SIZE.lightWall! : (DEVICE_SIZE[kind] ?? DEVICE_SIZE.socket!);
    const [w, h, dep] = size;
    const n = deviceFacing(plan, d) ?? { x: 0, y: -1 };
    const q = pointAlongFace(face!, d.offsetMm);
    const m = mats.deviceMat;
    mesh = new THREE.Mesh(new THREE.BoxGeometry(M(w), M(h), M(dep)), [m, m, m, m, mats.symbolMat(letter), m]);
    mesh.position.copy(V(q.x + (n.x * dep) / 2, q.y + (n.y * dep) / 2, lvl.elevationMm + d.heightMm));
    mesh.rotation.y = Math.atan2(n.x, n.y);
  }
  tagIn(p, mesh, { item: { kind: "device", id: d.id }, rank: 0, label: `${type?.name ?? kind} · ${room}`, levelId: lvl.id });
  p.group.add(mesh);
  p.boxes.set(d.id, new THREE.Box3().setFromObject(mesh).expandByScalar(0.15));
}

function buildAreas(top: Level, areas: readonly Plan["atticAreas"][number][], mats: Mats, p: PartOut) {
  const plane = top.elevationMm + top.atticCablePlaneMm;
  const order = { trunk: 0, avoid: 1, "keep-out": 2 } as const;
  for (const a of [...areas].sort((x, y) => order[x.kind] - order[y.kind])) {
    const z = plane + 8 + order[a.kind] * 6;
    const [fill, line] = mats.area[a.kind];
    const mesh = flat(a.polygon, [], z, fill);
    mesh.renderOrder = 3;
    const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(a.polygon.map((q) => V(q.x, q.y, z))), line);
    const name = { trunk: "Trunk area", avoid: "Avoid area", "keep-out": "Keep-out area" }[a.kind];
    tagIn(p, mesh, { item: { kind: "attic-area", id: a.id }, rank: 2, label: `Attic area · ${name}`, levelId: top.id });
    p.group.add(mesh, edge);
    p.boxes.set(a.id, new THREE.Box3().setFromObject(mesh).expandByScalar(0.3));
  }
}

/** Roof: height grid = cable plane + headroomAt, cut at 10 m; vertical shell on each outer face. */
function buildRoof(
  plan: Plan,
  level: Level,
  plane: number,
  footprint: readonly (readonly Pt[])[],
  g: THREE.Group,
  roofFill: THREE.Material,
  roofEdge: THREE.LineBasicMaterial,
  shellFill: THREE.Material,
  faces: Map<string, Face>,
  steep: string[],
) {
  const roof = level.roof!;
  let steepHit = false;
  // PROTOTYPE (perf ticket): ?roof=hoisted reads the eaves and the footprint once, not per grid point.
  const hoisted = new URLSearchParams(location.search).get("roof") === "hoisted";
  const eaves = hoisted ? plan.wallFaces.filter((f) => f.levelId === level.id && roof.kind === "gable" && roof.eaveWallFaceIds.includes(f.id)) : [];
  const tanPitch = roof.kind === "gable" ? Math.tan((roof.pitchDegrees * Math.PI) / 180) : 0;
  const fastHeadroom = (p: Pt): number | null => {
    if (roof.kind === "flat") return roof.kneeWallMm;
    if (eaves.length === 0) return null;
    let d = Infinity;
    for (const f of eaves) d = Math.min(d, segDist(p, f.a, f.b));
    return roof.kneeWallMm + tanPitch * d;
  };
  const inside = (p: Pt) => (hoisted ? footprint.some((r) => pointInRing(p, r)) : inBuilding(plan, level.id, p));
  const height = (p: Pt) => {
    const h = hoisted ? fastHeadroom(p) : headroomAt(plan, level.id, p);
    if (h === null) return null;
    if (h > ROOF_CUTOFF_MM) steepHit = true;
    return plane + Math.min(h, ROOF_CUTOFF_MM);
  };
  if (roof.kind === "gable" && height({ x: 0, y: 0 }) === null) return; // no eaves: attic floor only

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of footprint) for (const p of r) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  if (!Number.isFinite(x0)) return;
  const nx = Math.ceil((x1 - x0) / ROOF_CELL_MM);
  const ny = Math.ceil((y1 - y0) / ROOF_CELL_MM);
  const cell = Math.max((x1 - x0) / nx, (y1 - y0) / ny);
  const hAt: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) hAt.push(height({ x: Math.min(x1, x0 + i * cell), y: Math.min(y1, y0 + j * cell) }) ?? plane);
  const positions: number[] = [];
  const indices: number[] = [];
  const idx = new Map<number, number>();
  const vert = (i: number, j: number) => {
    const k = j * (nx + 1) + i;
    let v = idx.get(k);
    if (v === undefined) {
      v = positions.length / 3;
      positions.push(M(Math.min(x1, x0 + i * cell)), M(hAt[k]!), M(Math.min(y1, y0 + j * cell)));
      idx.set(k, v);
    }
    return v;
  };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const c = { x: x0 + (i + 0.5) * cell, y: y0 + (j + 0.5) * cell };
      if (!inside(c)) continue;
      const a = vert(i, j), b = vert(i + 1, j), cc = vert(i + 1, j + 1), d = vert(i, j + 1);
      indices.push(a, b, cc, a, cc, d);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const surface = new THREE.Mesh(geo, roofFill);
  surface.renderOrder = 4;
  g.add(surface);
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 12), roofEdge));

  // shell: knee walls on eaves, gable infills elsewhere (both = cable plane up to the roof line)
  const outer = new Set(outerWallFaceIds(plan, level.id));
  for (const id of outer) {
    const f = faces.get(id);
    if (!f) continue;
    const L = faceLen(f);
    const steps = Math.max(1, Math.ceil(L / 200));
    const pos: number[] = [];
    const line: THREE.Vector3[] = [];
    for (let s = 0; s <= steps; s++) {
      const p = pointAlongFace(f, (L * s) / steps);
      const h = height(p) ?? plane + roof.kneeWallMm;
      pos.push(M(p.x), M(plane), M(p.y), M(p.x), M(h), M(p.y));
      line.push(V(p.x, p.y, h));
    }
    const ix: number[] = [];
    for (let s = 0; s < steps; s++) ix.push(2 * s, 2 * s + 1, 2 * s + 3, 2 * s, 2 * s + 3, 2 * s + 2);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    sg.setIndex(ix);
    g.add(new THREE.Mesh(sg, shellFill));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), roofEdge));
  }
  if (steepHit) steep.push(level.id);
}
