import { levelsByElevation } from "./levels.ts";
import { bandReach, buildingFootprint } from "./building.ts";
import type { Ring } from "./geometry.ts";
import { distanceAlongFace, faceLength, pointAlongFace } from "./openings.ts";
import { roofModel, type RoofModel } from "./roof-model.ts";
import type { Plan } from "./schema.ts";

/*
 * The building as plain 3D shapes, for the 3D view: prisms (a plan polygon with a bottom and a top
 * height) and rectangular holes, never three.js objects. Heights are absolute mm (a Level's
 * elevation included); plan positions are plan mm. Every shape carries the ID of the Plan object
 * it comes from, so the app can build and reuse its meshes per object.
 */

type Point = { readonly x: number; readonly y: number };
type WallFace = Plan["wallFaces"][number];
type Wall = Plan["walls"][number];
type Level = Plan["levels"][number];
type Opening = Plan["openings"][number];

/** The ground Level's slab is this thick, whatever lies below it. */
export const GROUND_SLAB_MM = 200;

/** Overlaps shorter than this are rounding (an Opening that only touches a Wall's span). */
const TOUCH_MM = 1;

/** A window's glass: a vertical rectangle from `a` to `b` in plan, halfway through the Wall. */
export interface GlassPane {
  readonly a: Point;
  readonly b: Point;
  readonly bottomMm: number;
  readonly topMm: number;
}

/**
 * An Opening's hole through the whole band: from `fromMm` to `toMm` along the band (from its
 * `origin`), and from `bottomMm` to `topMm`. A door's hole starts at the floor; only a window has
 * glass.
 */
export interface OpeningHole {
  readonly openingId: string;
  readonly kind: "door" | "window";
  readonly fromMm: number;
  readonly toMm: number;
  readonly bottomMm: number;
  readonly topMm: number;
  readonly glass: GlassPane | null;
}

/**
 * A two-face Wall's band, extruded from `bottomMm` to `topMm`: the rectangle `ring` in plan,
 * `lengthMm` along `direction` from `origin` and `thicknessMm` across it along `normal` (toward
 * the Wall's second face). At a corner it runs on to its face ends, so it overlaps the Wall it
 * meets in a square block instead of being mitred.
 */
export interface WallBand {
  readonly wallId: string;
  readonly levelId: string;
  /** origin, origin + length, then the same across the thickness. */
  readonly ring: readonly [Point, Point, Point, Point];
  readonly origin: Point;
  readonly direction: Point;
  readonly normal: Point;
  readonly lengthMm: number;
  readonly thicknessMm: number;
  readonly bottomMm: number;
  readonly topMm: number;
  /** In order along the band. */
  readonly holes: readonly OpeningHole[];
}

/**
 * A Level's floor slab: the building outline (`buildingFootprint`: its rooms and Wall bands, which
 * overlap) extruded from `bottomMm` (the Level below's ceiling) to `topMm` (this Level's floor).
 */
export interface FloorSlab {
  readonly levelId: string;
  readonly rings: readonly Ring[];
  readonly bottomMm: number;
  readonly topMm: number;
}

export interface LevelModel {
  readonly levelId: string;
  readonly elevationMm: number;
  /** Null when the gap to the Level below is zero or negative, or the Level has no building yet. */
  readonly slab: FloorSlab | null;
  /** Its two-face Walls, in Plan order; Walls of one face (unpaired stretches) are left out. */
  readonly walls: readonly WallBand[];
}

export interface BuildingModel {
  /** Every Level, from the lowest elevation up. */
  readonly levels: readonly LevelModel[];
  /** The top Level's attic floor, roof and Attic areas; null for a Plan with no Levels. */
  readonly roof: RoofModel | null;
}

/**
 * A band and the Plan objects it was built from; while they are all the same objects, the band is
 * too, so the mesh layer can reuse a Wall's meshes by comparing bands.
 */
interface BandEntry {
  readonly inputs: readonly unknown[];
  readonly band: WallBand | null;
}
const bands = new WeakMap<Wall, BandEntry>();

const sameInputs = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

function holeIn(
  opening: Opening,
  face: WallFace,
  span: { fromMm: number; toMm: number },
  first: WallFace,
  start: number,
  band: Omit<WallBand, "holes">,
): OpeningHole | null {
  // Only the stretch of the Opening that lies in this Wall cuts it.
  const lo = Math.max(opening.offsetMm, span.fromMm);
  const hi = Math.min(opening.offsetMm + opening.widthMm, span.toMm);
  if (hi - lo <= TOUCH_MM) return null;
  const along = (mm: number) => distanceAlongFace(first, pointAlongFace(face, mm)) - start;
  const [p, q] = [along(lo), along(hi)];
  const fromMm = Math.max(0, Math.min(p, q));
  const toMm = Math.min(band.lengthMm, Math.max(p, q));
  const sill = opening.kind === "door" ? 0 : opening.sillMm;
  const bottomMm = band.bottomMm + sill;
  const topMm = Math.min(band.topMm, bottomMm + opening.heightMm);
  if (toMm - fromMm <= TOUCH_MM || topMm <= bottomMm) return null;
  const across = (mm: number): Point => ({
    x: band.origin.x + band.direction.x * mm + (band.normal.x * band.thicknessMm) / 2,
    y: band.origin.y + band.direction.y * mm + (band.normal.y * band.thicknessMm) / 2,
  });
  const glass = opening.kind === "window" ? { a: across(fromMm), b: across(toMm), bottomMm, topMm } : null;
  return { openingId: opening.id, kind: opening.kind, fromMm, toMm, bottomMm, topMm, glass };
}

function buildBand(
  wall: Wall,
  first: WallFace,
  second: WallFace,
  level: Level,
  openings: readonly Opening[],
): WallBand | null {
  const span2 = wall.spans[1];
  const length = faceLength(first);
  if (span2 === undefined || length === 0) return null;
  const direction = { x: (first.b.x - first.a.x) / length, y: (first.b.y - first.a.y) / length };
  const across = { x: -direction.y, y: direction.x };
  const mid = pointAlongFace(second, faceLength(second) / 2);
  const side = (mid.x - first.a.x) * across.x + (mid.y - first.a.y) * across.y;
  const normal = side < 0 ? { x: -across.x, y: -across.y } : across;
  const thicknessMm = Math.abs(side);
  // Both faces run on to their ends at corners (as in `buildingFootprint`); the band covers both.
  const r1 = bandReach(first, wall.spans[0]);
  const r2 = bandReach(second, span2);
  const ends = [
    r1.fromMm,
    r1.toMm,
    distanceAlongFace(first, pointAlongFace(second, r2.fromMm)),
    distanceAlongFace(first, pointAlongFace(second, r2.toMm)),
  ];
  const start = Math.min(...ends);
  const lengthMm = Math.max(...ends) - start;
  if (lengthMm <= TOUCH_MM) return null;
  const at = (along: number, out: number): Point => ({
    x: first.a.x + direction.x * along + normal.x * out,
    y: first.a.y + direction.y * along + normal.y * out,
  });
  const origin = at(start, 0);
  const shape = {
    wallId: wall.id,
    levelId: level.id,
    ring: [
      origin,
      at(start + lengthMm, 0),
      at(start + lengthMm, thicknessMm),
      at(start, thicknessMm),
    ] as const,
    origin,
    direction,
    normal,
    lengthMm,
    thicknessMm,
    bottomMm: level.elevationMm,
    topMm: level.elevationMm + wall.heightMm,
  };
  const holes = openings
    .flatMap((o) => {
      const onFirst = o.wallFaceId === first.id;
      const hole = holeIn(o, onFirst ? first : second, onFirst ? wall.spans[0] : span2, first, start, shape);
      return hole === null ? [] : [hole];
    })
    .sort((a, b) => a.fromMm - b.fromMm);
  return { ...shape, holes };
}

function slabOf(plan: Plan, level: Level, below: Level | undefined): FloorSlab | null {
  const topMm = level.elevationMm;
  const bottomMm = below === undefined ? topMm - GROUND_SLAB_MM : below.elevationMm + below.ceilingHeightMm;
  if (topMm - bottomMm <= 0) return null;
  const rings = buildingFootprint(plan, level.id);
  if (rings.length === 0) return null;
  return { levelId: level.id, rings, bottomMm, topMm };
}

function build(plan: Plan): BuildingModel {
  const faces = new Map(plan.wallFaces.map((f) => [f.id, f]));
  const levelById = new Map(plan.levels.map((l) => [l.id, l]));
  const openingsOn = new Map<string, Opening[]>();
  for (const o of plan.openings) {
    const list = openingsOn.get(o.wallFaceId);
    if (list === undefined) openingsOn.set(o.wallFaceId, [o]);
    else list.push(o);
  }
  const wallsOn = new Map<string, WallBand[]>();
  for (const wall of plan.walls) {
    if (wall.faceIds.length !== 2) continue;
    const first = faces.get(wall.faceIds[0]);
    const second = faces.get(wall.faceIds[1]!);
    const level = first && levelById.get(first.levelId);
    if (first === undefined || second === undefined || level === undefined) continue;
    const openings = [...(openingsOn.get(first.id) ?? []), ...(openingsOn.get(second.id) ?? [])];
    const inputs = [first, second, level, ...openings];
    let entry = bands.get(wall);
    if (entry === undefined || !sameInputs(entry.inputs, inputs)) {
      entry = { inputs, band: buildBand(wall, first, second, level, openings) };
      bands.set(wall, entry);
    }
    if (entry.band === null) continue;
    const list = wallsOn.get(level.id);
    if (list === undefined) wallsOn.set(level.id, [entry.band]);
    else list.push(entry.band);
  }
  const sorted = levelsByElevation(plan);
  return {
    levels: sorted.map((level, i) => ({
      levelId: level.id,
      elevationMm: level.elevationMm,
      slab: slabOf(plan, level, sorted[i - 1]),
      walls: wallsOn.get(level.id) ?? [],
    })),
    roof: roofModel(plan),
  };
}

const cache = new WeakMap<Plan, BuildingModel>();

/**
 * The building of a Plan as 3D shapes: per Level (lowest first) its floor slab and its Walls'
 * bands with their Openings' holes, and the top Level's attic floor, roof and Attic areas (see
 * roof-model.ts). Cached per
 * Plan value like `derive`: the same Plan gives the same model object, and a Wall whose faces,
 * Level and Openings are unchanged keeps the same band object.
 */
export function buildingModel(plan: Plan): BuildingModel {
  let model = cache.get(plan);
  if (model === undefined) {
    model = build(plan);
    cache.set(plan, model);
  }
  return model;
}
