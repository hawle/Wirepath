import { nextId } from "../ids.ts";
import { removeObjects } from "../references.ts";
import { ringAreaMm2, ringProblem } from "../geometry.ts";
import { AtticArea, type Plan } from "../schema.ts";
import { formatIssues } from "../serialize.ts";
import { EditError, requireTopLevel, type EditHandlers } from "./common.ts";

/** An Attic area smaller than this (mm2, 0.05 m2) is refused: it is a slip of the mouse, not a trunk or a chimney. */
export const MIN_ATTIC_AREA_MM2 = 50_000;

type Polygon = AtticArea["polygon"];
type Kind = AtticArea["kind"];

/** Refuse a polygon that is not a shape (fewer than 3 corners), crosses itself, or is too small. */
function checkPolygon(polygon: unknown): Polygon {
  const parsed = AtticArea.shape.polygon.safeParse(polygon);
  if (!parsed.success) throw new EditError(`invalid polygon: ${formatIssues(parsed.error).join("; ")}`);
  const problem = ringProblem(parsed.data);
  if (problem !== null) throw new EditError(`invalid polygon: ${problem}`);
  if (ringAreaMm2(parsed.data) < MIN_ATTIC_AREA_MM2) {
    throw new EditError("an Attic area must be at least 0.05 m² (500 cm²)");
  }
  return parsed.data;
}

function checkKind(kind: unknown): Kind {
  const parsed = AtticArea.shape.kind.safeParse(kind);
  if (!parsed.success) throw new EditError(`unknown Attic area kind: ${String(kind)}`);
  return parsed.data;
}

function requireArea(plan: Plan, areaId: string): AtticArea {
  const area = plan.atticAreas.find((a) => a.id === areaId);
  if (area === undefined) throw new EditError(`Attic area ${areaId} does not exist`);
  return area;
}

export const atticAreaEdits = {
  /**
   * Add an Attic area (a trunk, avoid or keep-out polygon) to the top Level. Overlaps with other
   * areas are fine; the strongest kind applies. Refuses a polygon that crosses itself or is under 0.05 m².
   */
  addAtticArea(
    plan: Plan,
    { levelId, kind, polygon }: { levelId: string; kind: Kind; polygon: Polygon },
  ): Plan {
    requireTopLevel(plan, levelId);
    const checked = checkPolygon(polygon);
    checkKind(kind);
    const counters = { ...plan.counters };
    const id = nextId(counters, "attic-area");
    return { ...plan, counters, atticAreas: [...plan.atticAreas, { id, levelId, kind, polygon: checked }] };
  },

  /**
   * Change an Attic area's kind or polygon (what is not named stays; the ID always does). A polygon
   * is checked like a new one. Dismissed Crossings on the area are dropped when it stops being an
   * Avoid area.
   */
  updateAtticArea(
    plan: Plan,
    { areaId, changes }: { areaId: string; changes: { kind?: Kind; polygon?: Polygon } },
  ): Plan {
    const old = requireArea(plan, areaId);
    const polygon = changes.polygon === undefined ? old.polygon : checkPolygon(changes.polygon);
    const kind = changes.kind === undefined ? old.kind : checkKind(changes.kind);
    if (polygon === old.polygon && kind === old.kind) return plan;
    const dropCrossings = old.kind === "avoid" && kind !== "avoid";
    return {
      ...plan,
      atticAreas: plan.atticAreas.map((a) => (a === old ? { ...a, kind, polygon } : a)),
      dismissedCrossings: dropCrossings
        ? plan.dismissedCrossings.filter((c) => c.atticAreaId !== areaId)
        : plan.dismissedCrossings,
    };
  },

  /** Delete an Attic area with whatever hangs off it (its dismissed Crossings). */
  deleteAtticArea(plan: Plan, { areaId }: { areaId: string }): Plan {
    requireArea(plan, areaId);
    return removeObjects(plan, "atticAreas", [areaId]);
  },
} satisfies EditHandlers;
