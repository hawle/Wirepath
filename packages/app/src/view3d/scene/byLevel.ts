import type { Plan } from "@wirepath/engine";

type Face = Plan["wallFaces"][number];
type Wall = Plan["walls"][number];
type Space = Plan["spaces"][number];
type Divider = Plan["roomDividers"][number];

/** A Level's own Plan objects, which its parts read (and so put in their keys). */
export interface LevelObjects {
  readonly faces: readonly Face[];
  readonly walls: readonly Wall[];
  readonly spaces: readonly Space[];
  readonly dividers: readonly Divider[];
}

const NONE: LevelObjects = { faces: [], walls: [], spaces: [], dividers: [] };
const cache = new WeakMap<Plan, ReadonlyMap<string, LevelObjects>>();

/** The Wall faces, Walls (by their first face), Spaces and Room dividers of each Level. */
function group(plan: Plan): ReadonlyMap<string, LevelObjects> {
  const cached = cache.get(plan);
  if (cached !== undefined) return cached;
  const byLevel = new Map<string, { faces: Face[]; walls: Wall[]; spaces: Space[]; dividers: Divider[] }>();
  const of = (levelId: string) => {
    let entry = byLevel.get(levelId);
    if (entry === undefined)
      byLevel.set(levelId, (entry = { faces: [], walls: [], spaces: [], dividers: [] }));
    return entry;
  };
  const faceLevel = new Map<string, string>();
  for (const face of plan.wallFaces) {
    faceLevel.set(face.id, face.levelId);
    of(face.levelId).faces.push(face);
  }
  for (const wall of plan.walls) {
    const levelId = faceLevel.get(wall.faceIds[0]);
    if (levelId !== undefined) of(levelId).walls.push(wall);
  }
  for (const space of plan.spaces) of(space.levelId).spaces.push(space);
  for (const divider of plan.roomDividers) of(divider.levelId).dividers.push(divider);
  cache.set(plan, byLevel);
  return byLevel;
}

export const levelObjects = (plan: Plan, levelId: string): LevelObjects => group(plan).get(levelId) ?? NONE;
