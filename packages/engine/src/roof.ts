import { compareIds } from "./ids.ts";
import { topLevel } from "./levels.ts";
import { outerWallFaceIds } from "./rooms.ts";
import type { Plan, Roof } from "./schema.ts";

/*
 * The top Level's roof as the tool reads it (glossary: Eave face, Proposal, Locked). The Plan
 * saves only what the user set: the roof's kind, pitch and Knee wall height once they change one
 * (`Level.roof`), and the Eave faces once they pick or unpick one (`Roof.eaveWallFaceIds`, which
 * makes them Locked). Everything else is proposed here, from the walls, on every read: so the
 * proposed Eave faces follow wall edits until the user locks them.
 */

/** The roof a top Level has until the user changes it: a gable at 35°, 300 mm Knee wall height, its Eave faces proposed. */
export const DEFAULT_ROOF: Roof = { kind: "gable", pitchDegrees: 35, kneeWallMm: 300 };

/** Outer Wall faces within this angle of the building's long axis are proposed as Eave faces. */
export const EAVE_ANGLE_TOLERANCE_DEGREES = 10;

/** A Level's roof, its Eave faces always given: the user's when Locked, else the Proposal's. */
export interface LevelRoof extends Readonly<Omit<Roof, "eaveWallFaceIds">> {
  readonly eaveWallFaceIds: readonly string[];
  /** The user picked or unpicked an Eave face, so wall edits no longer change them. */
  readonly eavesLocked: boolean;
}

/** A saved roof without its Locked Eave faces: the same values, the Eave faces proposed again. */
export function unlockedRoof({ eaveWallFaceIds: _locked, ...roof }: Roof): Roof {
  return roof;
}

type Face = Plan["wallFaces"][number];

/** A face's direction as a unit vector, or null for a face of no length. */
function direction(face: Face): { ux: number; uy: number } | null {
  const dx = face.b.x - face.a.x;
  const dy = face.b.y - face.a.y;
  const length = Math.hypot(dx, dy);
  return length === 0 ? null : { ux: dx / length, uy: dy / length };
}

/**
 * The faces a roof stands on: the outer Wall faces of the Level that belong to a Wall (both of
 * its faces drawn), sorted by ID. A line on its own (a fence, a face still waiting for its
 * partner) is outer too, but carries no roof.
 */
function roofFaces(plan: Plan, levelId: string): Face[] {
  const outer = outerWallFaceIds(plan, levelId);
  const paired = new Set(plan.walls.flatMap((w) => (w.faceIds.length === 2 ? w.faceIds : [])));
  return plan.wallFaces
    .filter((f) => f.levelId === levelId && outer.has(f.id) && paired.has(f.id) && direction(f) !== null)
    .sort((a, b) => compareIds(a.id, b.id));
}

/**
 * The Eave faces the tool proposes for a Level: the outer faces of its Walls along the building's
 * long axis. The axis is the long side of those faces' bounding rectangle, the smallest one turned
 * to the direction of one of them (a house drawn at an angle gets its own axis); a face counts
 * when it runs within EAVE_ANGLE_TOLERANCE_DEGREES of the axis. A rectangle house gets its two
 * long sides, an L-shaped one every outer face parallel to its main axis. Sorted by ID.
 */
export function proposedEaveFaces(plan: Plan, levelId: string): string[] {
  const faces = roofFaces(plan, levelId);
  const points = faces.flatMap((f) => [f.a, f.b]);
  let best: { ux: number; uy: number; long: number; short: number; area: number } | null = null;
  for (const face of faces) {
    const { ux, uy } = direction(face)!;
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of points) {
      const u = p.x * ux + p.y * uy;
      const v = p.y * ux - p.x * uy;
      [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
    }
    const [along, across] = [u1 - u0, v1 - v0];
    const area = along * across;
    // A smaller rectangle wins only by more than rounding; on a tie the first face (by ID) keeps it.
    if (best !== null && area >= best.area - 1e-9 * best.area) continue;
    best =
      along >= across
        ? { ux, uy, long: along, short: across, area }
        : { ux: -uy, uy: ux, long: across, short: along, area };
  }
  if (best === null) return [];
  const { ux, uy } = best;
  const tolerance = Math.sin((EAVE_ANGLE_TOLERANCE_DEGREES * Math.PI) / 180) + 1e-12;
  return faces
    .filter((f) => {
      const d = direction(f)!;
      return Math.abs(d.ux * uy - d.uy * ux) <= tolerance;
    })
    .map((f) => f.id);
}

const roofs = new WeakMap<Plan, Map<string, LevelRoof | null>>();

/**
 * A Level's roof: only the top Level has one. Its kind, pitch and Knee wall height are the saved
 * ones or DEFAULT_ROOF's; its Eave faces the user's Locked ones, or else the Proposal
 * (`proposedEaveFaces`). Null for any other Level, and for a top Level with no saved roof and no
 * outer faces of Walls yet (nothing to put a roof on). Cached per Plan.
 */
export function levelRoof(plan: Plan, levelId: string): LevelRoof | null {
  let perLevel = roofs.get(plan);
  if (perLevel === undefined) roofs.set(plan, (perLevel = new Map()));
  if (perLevel.has(levelId)) return perLevel.get(levelId)!;
  const roof = build(plan, levelId);
  perLevel.set(levelId, roof);
  return roof;
}

function build(plan: Plan, levelId: string): LevelRoof | null {
  const level = plan.levels.find((l) => l.id === levelId);
  if (level === undefined || topLevel(plan) !== level) return null;
  const { kind, pitchDegrees, kneeWallMm, eaveWallFaceIds: locked } = level.roof ?? DEFAULT_ROOF;
  if (locked !== undefined)
    return { kind, pitchDegrees, kneeWallMm, eaveWallFaceIds: locked, eavesLocked: true };
  if (level.roof === undefined && roofFaces(plan, levelId).length === 0) return null;
  return {
    kind,
    pitchDegrees,
    kneeWallMm,
    eaveWallFaceIds: proposedEaveFaces(plan, levelId),
    eavesLocked: false,
  };
}
