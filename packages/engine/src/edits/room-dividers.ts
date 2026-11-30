import { assignDeviceSpaces } from "../devices.ts";
import { nextId } from "../ids.ts";
import { JOIN_TOLERANCE_MM, retraceRooms } from "../rooms.ts";
import { Point, type Plan } from "../schema.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

type Pt = { x: number; y: number };

/** The distance from `p` to the segment a–b. */
function toSegment(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * Whether a Room divider may end at `point` on a Level: on one of its Wall faces or on another
 * of its Room dividers (not `dividerId`), within the joining tolerance (rooms.ts).
 */
export function isDividerEnd(plan: Plan, levelId: string, point: Pt, dividerId?: string): boolean {
  const near = (a: Pt, b: Pt) => toSegment(point, a, b) <= JOIN_TOLERANCE_MM;
  return (
    plan.wallFaces.some((f) => f.levelId === levelId && near(f.a, f.b)) ||
    plan.roomDividers.some(
      (d) =>
        d.levelId === levelId &&
        d.id !== dividerId &&
        d.polyline.some((q, i) => i > 0 && near(d.polyline[i - 1]!, q)),
    )
  );
}

/** A divider's polyline, checked: whole mm, no corner twice in a row, both ends on a face or divider. */
function checkedPolyline(plan: Plan, levelId: string, polyline: readonly Pt[], dividerId?: string): Pt[] {
  if (polyline.length < 2) throw new EditError("a Room divider needs two ends");
  for (const q of polyline) {
    if (!Point.safeParse(q).success)
      throw new EditError("a Room divider's corners must be whole millimetres");
  }
  if (polyline.some((q, i) => i > 0 && q.x === polyline[i - 1]!.x && q.y === polyline[i - 1]!.y)) {
    throw new EditError("a Room divider cannot have the same corner twice in a row");
  }
  for (const end of [polyline[0]!, polyline[polyline.length - 1]!]) {
    if (!isDividerEnd(plan, levelId, end, dividerId)) {
      throw new EditError("A Room divider ends on a Wall face or another divider");
    }
  }
  return polyline.map((q) => ({ x: q.x, y: q.y }));
}

export const roomDividerEdits = {
  /**
   * Add a Room divider to a Level, with the next `room-divider-<n>` ID: a polyline from a Wall
   * face or Room divider to another, with any number of corners between. The rooms of the Level
   * re-trace their loops, so a divider drawn across a room splits it (see `retraceRooms`). The
   * largest part keeps the room's ID, type and name; `keepPoint`, a point inside another part,
   * makes that part keep them instead (the largest then becomes a new room).
   */
  addRoomDivider(
    plan: Plan,
    { levelId, polyline, keepPoint }: { levelId: string; polyline: Pt[]; keepPoint?: Pt },
  ): Plan {
    requireLevel(plan, levelId);
    const checked = checkedPolyline(plan, levelId, polyline);
    const counters = { ...plan.counters };
    const divider = { id: nextId(counters, "room-divider"), levelId, polyline: checked };
    const next = { ...plan, counters, roomDividers: [...plan.roomDividers, divider] };
    return assignDeviceSpaces(
      retraceRooms(next, [levelId], { split: true, ...(keepPoint === undefined ? {} : { keep: keepPoint }) }),
    );
  },

  /** Give a Room divider a new polyline (its corners moved, added or removed); the rooms follow. */
  updateRoomDivider(plan: Plan, { dividerId, polyline }: { dividerId: string; polyline: Pt[] }): Plan {
    const divider = requireDivider(plan, dividerId);
    const checked = checkedPolyline(plan, divider.levelId, polyline, dividerId);
    const roomDividers = plan.roomDividers.map((d) => (d === divider ? { ...d, polyline: checked } : d));
    return assignDeviceSpaces(retraceRooms({ ...plan, roomDividers }, [divider.levelId], { split: true }));
  },

  /**
   * Delete Room dividers. The rooms re-trace their loops; two rooms the divider kept apart now
   * share one loop, keep their outlines and wait for `mergeRooms` (see `roomMerges`).
   */
  deleteRoomDividers(plan: Plan, { dividerIds }: { dividerIds: string[] }): Plan {
    if (dividerIds.length === 0) throw new EditError("no Room dividers to delete");
    const levelIds = dividerIds.map((id) => requireDivider(plan, id).levelId);
    const roomDividers = plan.roomDividers.filter((d) => !dividerIds.includes(d.id));
    return assignDeviceSpaces(retraceRooms({ ...plan, roomDividers }, levelIds));
  },
} satisfies EditHandlers;

function requireDivider(plan: Plan, dividerId: string) {
  const divider = plan.roomDividers.find((d) => d.id === dividerId);
  if (divider === undefined) throw new EditError(`Room divider ${dividerId} does not exist`);
  return divider;
}
