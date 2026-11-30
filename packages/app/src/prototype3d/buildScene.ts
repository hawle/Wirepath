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

function tag(obj: THREE.Object3D, pick: Pick, pickables: THREE.Object3D[]) {
  obj.userData.pick = pick;
  pickables.push(obj);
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

export function buildScene(plan: Plan, pal: Palette): Built {
  const root = new THREE.Group();
  const levelsG = new Map<string, THREE.Group>();
  const roofs = new Map<string, THREE.Group>();
  const pickables: THREE.Object3D[] = [];
  const boxes = new Map<string, THREE.Box3>();
  const steepLevels: string[] = [];
  const faces = new Map(plan.wallFaces.map((f) => [f.id, f]));
  const levels = sorted(plan);
  const top = levels.at(-1);
  const spaceName = new Map(plan.spaces.map((s) => [s.id, s.name]));
  const catalogDevice = new Map(plan.catalog.deviceTypes.map((d) => [d.id, d]));
  const catalogOpening = new Map(plan.catalog.openingTypes.map((d) => [d.id, d]));

  const wallFill = fillMat(pal.wall, 0.07);
  const wallEdge = lineMat(pal.wall, 0.42);
  const slabMat = new THREE.MeshLambertMaterial({ color: pal.slab });
  // Slabs above the ground are see-through like the Milestone 0 ceilings, so the rooms below show.
  const upperSlab = fillMat(pal.ceiling, 0.16);
  const slabEdge = lineMat(pal.wall, 0.3);
  const seeThroughPrism = (ring: readonly Pt[], b: number, t: number) => {
    const m = prism(ring, b, t, upperSlab);
    m.renderOrder = 2;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), slabEdge);
    e.position.copy(m.position);
    const grp = new THREE.Group();
    grp.add(m, e);
    return grp;
  };
  const roomMat = new THREE.MeshLambertMaterial({ color: pal.room, side: THREE.DoubleSide });
  const glassMat = fillMat(pal.glass, 0.16);
  const dividerMat = lineMat(pal.wall, 0.8);
  const pickMat = new THREE.MeshBasicMaterial({ visible: false });
  const roofFill = fillMat(pal.ceiling, 0.14);
  const roofEdge = lineMat(pal.wall, 0.35);
  const shellFill = fillMat(pal.ceiling, 0.1);
  const deviceMat = new THREE.MeshLambertMaterial({ color: pal.device });

  const levelOfFace = (id: string) => faces.get(id)?.levelId;
  const levelById = new Map(plan.levels.map((l) => [l.id, l]));

  for (const [i, level] of levels.entries()) {
    const g = new THREE.Group();
    g.name = level.name;
    levelsG.set(level.id, g);
    root.add(g);
    const base = level.elevationMm;
    const footprint = buildingFootprint(plan, level.id);

    // ---------- floor slab under this Level ----------
    const below = levels[i - 1];
    const slabBottom = below === undefined ? base - 200 : below.elevationMm + below.ceilingHeightMm;
    if (slabBottom < base)
      for (const ring of footprint)
        g.add(below === undefined ? prism(ring, slabBottom, base - 1, slabMat) : seeThroughPrism(ring, slabBottom, base - 1));

    // ---------- room floors ----------
    for (const s of plan.spaces) {
      if (s.levelId !== level.id || s.kind === "outdoor") continue;
      const mesh = flat(s.polygon.outline, s.polygon.holes, base + 2, roomMat);
      tag(mesh, { item: { kind: "space", id: s.id }, rank: 4, label: `Room · ${s.name}`, levelId: level.id }, pickables);
      g.add(mesh);
      const b = new THREE.Box3().setFromObject(mesh);
      b.max.y = M(base + level.ceilingHeightMm);
      boxes.set(s.id, b);
    }

    // ---------- room dividers ----------
    for (const d of plan.roomDividers) {
      if (d.levelId !== level.id) continue;
      const pts = d.polyline.map((p) => V(p.x, p.y, base + 6));
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), dividerMat));
      for (let k = 1; k < d.polyline.length; k++) {
        const a = d.polyline[k - 1]!;
        const b = d.polyline[k]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const ribbon = new THREE.Mesh(new THREE.BoxGeometry(M(len), M(30), M(160)), pickMat);
        ribbon.position.copy(V((a.x + b.x) / 2, (a.y + b.y) / 2, base + 15));
        ribbon.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
        tag(ribbon, { item: { kind: "divider", id: d.id }, rank: 2, label: "Room divider", levelId: level.id }, pickables);
        g.add(ribbon);
      }
      boxes.set(d.id, new THREE.Box3().setFromPoints(pts).expandByScalar(0.3));
    }
  }

  // ---------- walls, with Openings as holes ----------
  for (const wall of plan.walls) {
    if (wall.faceIds.length !== 2) continue; // unpaired faces are not drawn in 3D
    const first = faces.get(wall.faceIds[0]);
    const second = faces.get(wall.faceIds[1]!);
    const level = first && levelById.get(first.levelId);
    const g = level && levelsG.get(level.id);
    if (!first || !second || !level || !g) continue;
    const L = faceLen(first);
    const span = wall.spans[0];
    const T = wall.thicknessMm;
    const from = span.fromMm <= 600 ? 0 : span.fromMm; // like buildingFootprint: run on to the face end at corners
    const to = L - span.toMm <= 600 ? L : span.toMm;
    if (to - from < 1) continue;
    const H = wall.heightMm;

    // Which side the partner lies on (unit normal of the first face toward the second).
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
    for (const o of plan.openings) {
      if (o.wallFaceId !== first.id && o.wallFaceId !== second.id) continue;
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
    // Doors start at the floor: a hole touching the bottom edge must be cut by splitting the outline.
    const outline: THREE.Vector2[] = [new THREE.Vector2(M(from), 0)];
    for (const h of [...holes].filter((h) => h.sill === 0).sort((p, q) => p.s - q.s)) {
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
    // Local frame: x along the first face, y up, z across toward the partner.
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(ux, 0, uy),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(nx, 0, ny),
    );
    const place = (obj: THREE.Object3D) => {
      obj.applyMatrix4(basis);
      obj.position.add(V(first.a.x, first.a.y, level.elevationMm));
      return obj;
    };
    const fill = place(new THREE.Mesh(geo, wallFill));
    fill.renderOrder = 1;
    const edge = place(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), wallEdge));
    const n1 = [...wall.faceIds].map((id) => id).join(" / ");
    tag(fill, { item: { kind: "wall", id: wall.id }, rank: 3, label: `Wall · ${T} mm`, levelId: level.id }, pickables);
    fill.userData.wallId = n1;
    g.add(fill, edge);
    boxes.set(wall.id, new THREE.Box3().setFromObject(fill));

    for (const h of holes) {
      const o = h.opening;
      const typeName = catalogOpening.get(o.type)?.name ?? o.kind;
      // pick box filling the hole
      const box = new THREE.Mesh(new THREE.BoxGeometry(M(h.e - h.s), M(h.top - h.sill), M(T + 20)), pickMat);
      box.position.set(M((h.s + h.e) / 2), M((h.sill + h.top) / 2), M(T / 2));
      place(box);
      tag(box, { item: { kind: "opening", id: o.id }, rank: 1, label: `${o.kind === "door" ? "Door" : "Window"} · ${typeName}`, levelId: level.id }, pickables);
      g.add(box);
      boxes.set(o.id, new THREE.Box3().setFromObject(box));
      if (o.kind === "window") {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(M(h.e - h.s), M(h.top - h.sill)), glassMat);
        pane.position.set(M((h.s + h.e) / 2), M((h.sill + h.top) / 2), M(T / 2));
        place(pane);
        g.add(pane);
      }
    }
  }

  // ---------- devices ----------
  const symbolCache = new Map<string, THREE.Material>();
  const symbolMat = (letter: string) => {
    let m = symbolCache.get(letter);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ map: symbolTexture(letter, pal.paper, pal.device) });
      symbolCache.set(letter, m);
    }
    return m;
  };
  for (const d of plan.devices) {
    const type = catalogDevice.get(d.type);
    const kind = type?.kind ?? "socket";
    const space = plan.spaces.find((s) => s.id === d.spaceId);
    const level = space && levelById.get(space.levelId);
    const faceLevel = d.mount !== "ceiling" ? levelById.get(levelOfFace(d.wallFaceId) ?? "") : undefined;
    const lvl = faceLevel ?? level;
    if (!lvl) continue;
    const g = levelsG.get(lvl.id)!;
    const letter = { board: "B", socket: "S", switch: "Sw", light: "L", appliance: "A" }[kind] ?? "?";
    let mesh: THREE.Mesh;
    if (d.mount === "ceiling") {
      const [w, h, dep] = DEVICE_SIZE.lightCeiling!;
      const mats = [deviceMat, deviceMat, deviceMat, symbolMat(letter), deviceMat, deviceMat]; // -y face shows symbol
      mesh = new THREE.Mesh(new THREE.BoxGeometry(M(w), M(h), M(dep)), mats);
      mesh.position.copy(V(d.position.x, d.position.y, lvl.elevationMm + lvl.ceilingHeightMm - h / 2));
    } else {
      const face = faces.get(d.wallFaceId);
      if (!face) continue;
      const size = kind === "light" ? DEVICE_SIZE.lightWall! : (DEVICE_SIZE[kind] ?? DEVICE_SIZE.socket!);
      const [w, h, dep] = size;
      const n = deviceFacing(plan, d) ?? { x: 0, y: -1 };
      const p = pointAlongFace(face, d.offsetMm);
      const mats = [deviceMat, deviceMat, deviceMat, deviceMat, symbolMat(letter), deviceMat]; // +z face front
      mesh = new THREE.Mesh(new THREE.BoxGeometry(M(w), M(h), M(dep)), mats);
      mesh.position.copy(V(p.x + (n.x * dep) / 2, p.y + (n.y * dep) / 2, lvl.elevationMm + d.heightMm));
      mesh.rotation.y = Math.atan2(n.x, n.y);
    }
    const room = spaceName.get(d.spaceId) ?? "";
    tag(mesh, { item: { kind: "device", id: d.id }, rank: 0, label: `${type?.name ?? kind} · ${room}`, levelId: lvl.id }, pickables);
    g.add(mesh);
    boxes.set(d.id, new THREE.Box3().setFromObject(mesh).expandByScalar(0.15));
  }

  // ---------- top Level: attic floor, roof, attic areas ----------
  if (top !== undefined) {
    const g = new THREE.Group();
    roofs.set(top.id, g);
    levelsG.get(top.id)!.add(g);
    const ceiling = top.elevationMm + top.ceilingHeightMm;
    const plane = top.elevationMm + top.atticCablePlaneMm;
    const footprint = buildingFootprint(plan, top.id);
    if (plane > ceiling) for (const ring of footprint) levelsG.get(top.id)!.add(seeThroughPrism(ring, ceiling, plane));
    if (top.roof !== undefined) buildRoof(plan, top, plane, footprint, g, roofFill, roofEdge, shellFill, faces, steepLevels);

    // attic areas: strongest kind on top
    const order = { trunk: 0, avoid: 1, "keep-out": 2 } as const;
    const colors = { trunk: pal.trunk, avoid: pal.avoid, "keep-out": pal.keepout };
    for (const a of [...plan.atticAreas].filter((a) => a.levelId === top.id).sort((p, q) => order[p.kind] - order[q.kind])) {
      const z = plane + 8 + order[a.kind] * 6;
      const mesh = flat(a.polygon, [], z, fillMat(colors[a.kind], 0.3));
      mesh.renderOrder = 3;
      const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(a.polygon.map((p) => V(p.x, p.y, z))), lineMat(colors[a.kind], 0.9));
      const name = { trunk: "Trunk area", avoid: "Avoid area", "keep-out": "Keep-out area" }[a.kind];
      tag(mesh, { item: { kind: "attic-area", id: a.id }, rank: 2, label: `Attic area · ${name}`, levelId: top.id }, pickables);
      levelsG.get(top.id)!.add(mesh, edge); // areas stay visible when the roof is off
      boxes.set(a.id, new THREE.Box3().setFromObject(mesh).expandByScalar(0.3));
    }
  }

  // ---------- ground plane ----------
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 3, 5));
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(size.x, size.z) * 3 + 20, Math.max(size.x, size.z) * 3 + 20),
    new THREE.MeshLambertMaterial({ color: pal.paper.clone().lerp(pal.slab, 0.35) }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(center.x, M(-205), center.z);
  root.add(ground);

  return { root, levels: levelsG, roofs, pickables, boxes, bounds, steepLevels };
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
  const height = (p: Pt) => {
    const h = headroomAt(plan, level.id, p);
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
      if (!inBuilding(plan, level.id, c)) continue;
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
