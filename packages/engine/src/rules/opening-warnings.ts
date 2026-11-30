import type { Warning } from "../derived.ts";
import { openingsOverlapping } from "../openings.ts";
import type { Plan } from "../schema.ts";

/** Stretches that overlap by less than this are rounding, not a straddle (a jamb on a Wall's end). */
const TOUCH_MM = 1;

/**
 * An Opening that lies across the end of a Wall (where the face is paired and unpaired, or a
 * second Wall begins) cannot be cut through one Wall. Raised once per Opening; its objects are the
 * Opening, then the Walls it overlaps.
 */
export function openingStraddlesWalls(plan: Plan): Warning[] {
  return plan.openings.flatMap((opening): Warning[] => {
    const lo = opening.offsetMm;
    const hi = lo + opening.widthMm;
    const walls = plan.walls.filter((wall) => {
      const i = wall.faceIds.indexOf(opening.wallFaceId);
      if (i < 0) return false;
      const span = wall.spans[i]!;
      return Math.min(hi, span.toMm) - Math.max(lo, span.fromMm) > TOUCH_MM;
    });
    if (walls.length < 2) return [];
    return [
      {
        ruleId: "opening-straddles-walls",
        severity: "warning",
        objectIds: [opening.id, ...walls.map((w) => w.id)],
        message: "Opening straddles two Walls",
      },
    ];
  });
}

/**
 * Two Openings that cut the same stretch of a Wall, on one face or on the two faces of it.
 * Touching at a jamb is fine. Placing refuses an overlap; this catches one an edit makes (a face
 * moved or newly paired). Raised once per pair.
 */
export function openingsOverlap(plan: Plan): Warning[] {
  const warnings: Warning[] = [];
  const seen = new Set<string>();
  for (const opening of plan.openings) {
    for (const other of openingsOverlapping(
      plan,
      opening.wallFaceId,
      opening.offsetMm,
      opening.widthMm,
      opening.id,
    )) {
      const key = [opening.id, other.id].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      warnings.push({
        ruleId: "openings-overlap",
        severity: "warning",
        objectIds: [opening.id, other.id],
        message: "Openings overlap",
      });
    }
  }
  return warnings;
}

/** An Opening whose top (sill plus height) is above the ceiling of its Level. */
export function openingTallerThanRoom(plan: Plan): Warning[] {
  return plan.openings.flatMap((opening): Warning[] => {
    const face = plan.wallFaces.find((f) => f.id === opening.wallFaceId);
    const level = plan.levels.find((l) => l.id === face?.levelId);
    if (level === undefined) return [];
    const topMm = opening.sillMm + opening.heightMm;
    if (topMm <= level.ceilingHeightMm) return [];
    return [
      {
        ruleId: "opening-taller-than-room",
        severity: "warning",
        objectIds: [opening.id],
        params: { topMm, ceilingMm: level.ceilingHeightMm },
        message: "Opening taller than the room",
      },
    ];
  });
}
