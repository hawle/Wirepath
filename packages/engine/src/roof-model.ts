import { buildingFootprint } from "./building.ts";
import type { FloorSlab } from "./building-model.ts";
import type { Ring } from "./geometry.ts";
import { distanceToSegment, eaveSegments, headroomFunction } from "./headroom.ts";
import { faceLength, pointAlongFace } from "./openings.ts";
import { outerWallFaceIds } from "./rooms.ts";
import type { Plan } from "./schema.ts";

/*
 * The top Level's attic and roof as plain 3D shapes (see building-model.ts): the attic floor, the
 * roof surface as a height grid, the vertical shell under it and the Attic areas. Heights are
 * absolute mm. The surface reads the eaves and the building footprint once per roof, not once per
 * grid point (per-point lookups were most of the prototype's rebuild cost).
 */

type Point = { readonly x: number; readonly y: number };
type Level = Plan["levels"][number];
type AtticArea = Plan["atticAreas"][number];

/** The roof is drawn no higher than this above the cable plane; above it is "Roof too steep to draw". */
export const ROOF_CUTOFF_MM = 10_000;
/** The roof surface's grid cells are about this size. */
const ROOF_CELL_MM = 100;
/** The shell's roof line is sampled at least this often along a face. */
const SHELL_STEP_MM = 200;

/**
 * The roof surface: a grid of `columns` by `rows` cells of `cellXMm` by `cellYMm` from
 * (`originX`, `originY`) over the building outline's bounding box. `heightsMm` holds the absolute
 * height of each grid point, row by row ((columns + 1) by (rows + 1); point (i, j) lies at
 * originX + i * cellXMm, originY + j * cellYMm): cable plane + `headroomAt`, cut off at
 * ROOF_CUTOFF_MM above the plane. `inside` is 1 for each cell (row by row) whose centre lies in the
 * building; draw only those. A flat roof is the same grid at one height: the lid.
 */
export interface RoofSurface {
  readonly originX: number;
  readonly originY: number;
  readonly cellXMm: number;
  readonly cellYMm: number;
  readonly columns: number;
  readonly rows: number;
  readonly heightsMm: Float64Array;
  readonly inside: Uint8Array;
}

/**
 * One vertical piece of the roof shell, on an outer Wall face: from the cable plane (`bottomMm`)
 * up to the roof line, given as `profile` points along the face (its ends included) with their
 * absolute top height. A knee wall stands on each Eave face (up to the Knee wall height); a gable
 * infill on each other outer face (up to the roof line). Under a flat roof every outer face has a
 * knee wall up to the lid.
 */
export interface RoofShellWall {
  readonly faceId: string;
  readonly kind: "knee-wall" | "gable-infill";
  readonly bottomMm: number;
  readonly profile: readonly { readonly x: number; readonly y: number; readonly topMm: number }[];
}

/** An Attic area as a flat polygon on the cable plane. */
export interface AtticAreaShape {
  readonly atticAreaId: string;
  readonly kind: AtticArea["kind"];
  readonly polygon: readonly Point[];
  readonly heightMm: number;
}

export interface RoofModel {
  /** The top Level, which the attic and the roof belong to. */
  readonly levelId: string;
  /** The attic cable plane, absolute. */
  readonly cablePlaneMm: number;
  /** The building outline from the top Level's ceiling to the cable plane; null if the plane is at or below the ceiling, or there is no building. */
  readonly atticFloor: FloorSlab | null;
  /** Null without a roof, for a gable roof without Eave faces, or without a building. */
  readonly surface: RoofSurface | null;
  /** Empty whenever `surface` is null. */
  readonly shell: readonly RoofShellWall[];
  /** The top Level's Attic areas, the strongest kind last (drawn on top): trunk, avoid, keep-out. */
  readonly atticAreas: readonly AtticAreaShape[];
  /** The roof rises more than ROOF_CUTOFF_MM above the cable plane somewhere over the building, so it is cut off there. */
  readonly tooSteep: boolean;
}

const STRENGTH = { trunk: 0, avoid: 1, "keep-out": 2 } as const;

/** The Level with the highest elevation (the last of equals in Plan order), or undefined. */
export function topLevel(plan: Plan): Level | undefined {
  let top: Level | undefined;
  for (const l of plan.levels) if (top === undefined || l.elevationMm >= top.elevationMm) top = l;
  return top;
}

/** The bounding box of rings, or null if they have no points. */
function bounds(rings: readonly (readonly Point[])[]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings)
    for (const p of r) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}

/**
 * Which cells of the grid have their centre in one of the rings: a scanline per row instead of a
 * point-in-ring test per cell, with the same crossing rule as `pointInRing`.
 */
function insideCells(rings: readonly Ring[], g: Omit<RoofSurface, "heightsMm" | "inside">): Uint8Array {
  const inside = new Uint8Array(g.columns * g.rows);
  const crossings: number[] = [];
  for (let j = 0; j < g.rows; j++) {
    const y = g.originY + (j + 0.5) * g.cellYMm;
    for (const ring of rings) {
      crossings.length = 0;
      for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) {
        const a = ring[k]!;
        const b = ring[m]!;
        if (a.y > y !== b.y > y) crossings.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x);
      }
      crossings.sort((p, q) => p - q);
      // A centre is inside when an odd number of crossings lie to its right: [c0, c1), [c2, c3), ...
      for (let c = 0; c + 1 < crossings.length; c += 2) {
        const from = Math.max(0, Math.ceil((crossings[c]! - g.originX) / g.cellXMm - 0.5));
        for (let i = from; i < g.columns; i++) {
          const x = g.originX + (i + 0.5) * g.cellXMm;
          if (x < crossings[c]!) continue;
          if (x >= crossings[c + 1]!) break;
          inside[j * g.columns + i] = 1;
        }
      }
    }
  }
  return inside;
}

function surfaceOf(
  footprint: readonly Ring[],
  plane: number,
  headroom: (p: Point) => number,
): { surface: RoofSurface; steep: boolean } | null {
  const box = bounds(footprint);
  if (box === null || box.x1 <= box.x0 || box.y1 <= box.y0) return null;
  const columns = Math.ceil((box.x1 - box.x0) / ROOF_CELL_MM);
  const rows = Math.ceil((box.y1 - box.y0) / ROOF_CELL_MM);
  const grid = {
    originX: box.x0,
    originY: box.y0,
    cellXMm: (box.x1 - box.x0) / columns,
    cellYMm: (box.y1 - box.y0) / rows,
    columns,
    rows,
  };
  const inside = insideCells(footprint, grid);
  const heightsMm = new Float64Array((columns + 1) * (rows + 1));
  // A grid point is over the building when a cell inside uses it.
  const used = new Uint8Array(heightsMm.length);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      if (inside[j * columns + i] !== 1) continue;
      const k = j * (columns + 1) + i;
      used[k] = used[k + 1] = used[k + columns + 1] = used[k + columns + 2] = 1;
    }
  let steep = false;
  for (let j = 0, k = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++, k++) {
      const h = headroom({ x: grid.originX + i * grid.cellXMm, y: grid.originY + j * grid.cellYMm });
      if (h > ROOF_CUTOFF_MM && used[k] === 1) steep = true;
      heightsMm[k] = plane + Math.min(h, ROOF_CUTOFF_MM);
    }
  return { surface: { ...grid, heightsMm, inside }, steep };
}

function build(plan: Plan, top: Level): RoofModel {
  const ceiling = top.elevationMm + top.ceilingHeightMm;
  const plane = top.elevationMm + top.atticCablePlaneMm;
  const footprint = buildingFootprint(plan, top.id);
  const atticFloor =
    plane > ceiling && footprint.length > 0
      ? { levelId: top.id, rings: footprint, bottomMm: ceiling, topMm: plane }
      : null;
  const atticAreas = plan.atticAreas
    .filter((a) => a.levelId === top.id)
    .sort((a, b) => STRENGTH[a.kind] - STRENGTH[b.kind])
    .map((a) => ({ atticAreaId: a.id, kind: a.kind, polygon: a.polygon, heightMm: plane }));
  const roof = top.roof;
  const headroom = headroomFunction(plan, top.id);
  const built = roof !== undefined && headroom !== null ? surfaceOf(footprint, plane, headroom) : null;
  if (roof === undefined || headroom === null || built === null) {
    return {
      levelId: top.id,
      cablePlaneMm: plane,
      atticFloor,
      surface: null,
      shell: [],
      atticAreas,
      tooSteep: false,
    };
  }
  let tooSteep = built.steep;
  const eaves = new Set(roof.eaveWallFaceIds);
  const outer = outerWallFaceIds(plan, top.id);
  const knee = Math.min(roof.kneeWallMm, ROOF_CUTOFF_MM);
  const shell = plan.wallFaces.flatMap((face): RoofShellWall[] => {
    if (face.levelId !== top.id || !outer.has(face.id)) return [];
    const kneeWall = roof.kind === "flat" || eaves.has(face.id);
    const length = faceLength(face);
    const steps = Math.max(1, Math.ceil(length / SHELL_STEP_MM));
    const profile = Array.from({ length: steps + 1 }, (_, s) => {
      const p = pointAlongFace(face, (length * s) / steps);
      const h = kneeWall ? roof.kneeWallMm : headroom(p);
      if (h > ROOF_CUTOFF_MM) tooSteep = true;
      return { x: p.x, y: p.y, topMm: plane + (kneeWall ? knee : Math.min(h, ROOF_CUTOFF_MM)) };
    });
    return [{ faceId: face.id, kind: kneeWall ? "knee-wall" : "gable-infill", bottomMm: plane, profile }];
  });
  return {
    levelId: top.id,
    cablePlaneMm: plane,
    atticFloor,
    surface: built.surface,
    shell,
    atticAreas,
    tooSteep,
  };
}

/**
 * A roof and the Plan objects it was built from; while they are all the same objects, so is the
 * roof (the mesh layer reuses the roof part by comparing roofs).
 */
interface RoofEntry {
  readonly inputs: readonly unknown[];
  readonly roof: RoofModel;
}
const roofs = new WeakMap<Level, RoofEntry>();
const perPlan = new WeakMap<Plan, RoofModel | null>();

const inputsOf = (plan: Plan) => [
  plan.wallFaces,
  plan.walls,
  plan.spaces,
  plan.roomDividers,
  plan.atticAreas,
];

/**
 * The top Level's attic floor, roof and Attic areas (null for a Plan with no Levels). Cached per
 * Plan, and the same object while the top Level, the Wall faces, Walls, Spaces, Room dividers and
 * Attic areas are the same objects.
 */
export function roofModel(plan: Plan): RoofModel | null {
  if (perPlan.has(plan)) return perPlan.get(plan)!;
  const top = topLevel(plan);
  let roof: RoofModel | null = null;
  if (top !== undefined) {
    const inputs = inputsOf(plan);
    const entry = roofs.get(top);
    if (entry !== undefined && entry.inputs.every((x, i) => x === inputs[i])) roof = entry.roof;
    else {
      roof = build(plan, top);
      roofs.set(top, { inputs, roof });
    }
  }
  perPlan.set(plan, roof);
  return roof;
}

/**
 * Whether the top Level's roof is cut off at ROOF_CUTOFF_MM (Warning rule "Roof too steep to
 * draw"). Most roofs are far from it: the highest a gable can rise over the building is bounded by
 * the farthest corner of the building's bounding box from any one Eave face, so the roof grid is
 * built only when that bound reaches the cut-off.
 */
export function roofTooSteep(plan: Plan): string | null {
  const top = topLevel(plan);
  const roof = top?.roof;
  if (top === undefined || roof === undefined) return null;
  if (roof.kind === "gable") {
    const eaves = eaveSegments(plan, top.id);
    if (eaves.length === 0) return null;
    const box = bounds([
      ...buildingFootprint(plan, top.id),
      ...plan.wallFaces.filter((f) => f.levelId === top.id).map((f) => [f.a, f.b]),
    ]);
    if (box === null) return null;
    const corners = [
      { x: box.x0, y: box.y0 },
      { x: box.x1, y: box.y0 },
      { x: box.x0, y: box.y1 },
      { x: box.x1, y: box.y1 },
    ];
    // The distance to one segment is convex, so its largest over the box is at a corner.
    const reach = Math.min(
      ...eaves.map((e) => Math.max(...corners.map((c) => distanceToSegment(c, e.a, e.b)))),
    );
    const highest = roof.kneeWallMm + Math.tan((roof.pitchDegrees * Math.PI) / 180) * reach;
    if (highest < ROOF_CUTOFF_MM - 1) return null;
  } else if (roof.kneeWallMm <= ROOF_CUTOFF_MM) return null;
  return roofModel(plan)?.tooSteep ? top.id : null;
}
