import { pointInside, type Plan, type Region } from "@wirepath/engine";
import { insideRegion } from "../canvas/geometry.ts";
import type { Point } from "../view/matrix.ts";

/** One part a Room divider cuts a room into. */
export interface SplitPart {
  readonly region: Region;
  /** A point well inside the part: what the engine's `keepPoint` takes to keep the room there. */
  readonly point: Point;
}

/** A Room divider about to cut a room, while the user chooses which part keeps the room. */
export interface RoomSplit {
  /** The edit that draws the divider; the choice adds its `keepPoint`. */
  readonly edit: { readonly levelId: string; readonly polyline: readonly Point[] };
  /** The name of the room that is cut. */
  readonly name: string;
  /** Largest first: the part the engine keeps unless told otherwise. */
  readonly parts: readonly SplitPart[];
  /** The index in `parts` of the part that keeps the room. */
  readonly keep: number;
}

/** The rooms of one Level: another Level's room can lie in the same place. */
const roomsOf = (plan: Plan, levelId: string) =>
  plan.spaces
    .filter((s): s is typeof s & { kind: "room" | "attic" } => s.kind !== "outdoor")
    .filter((s) => s.levelId === levelId);

/**
 * The room a divider edit cut into two or more parts, from the Plan before it and the Plan the
 * edit made (its default result: the largest part kept the room). Null when it cut no room; when
 * it cut several, the first.
 */
export function roomSplitOf(before: Plan, after: Plan, edit: RoomSplit["edit"]): RoomSplit | null {
  const known = new Set(before.spaces.map((s) => s.id));
  const made = roomsOf(after, edit.levelId).filter((s) => !known.has(s.id));
  for (const old of roomsOf(before, edit.levelId)) {
    const kept = after.spaces.find((s) => s.id === old.id);
    if (kept === undefined || kept.kind === "outdoor") continue;
    const cut = made.filter((s) => insideRegion(old.polygon, pointInside(s.polygon)));
    if (cut.length === 0) continue;
    const parts = [kept, ...cut].map((s) => ({ region: s.polygon, point: pointInside(s.polygon) }));
    return { edit, name: old.name, parts, keep: 0 };
  }
  return null;
}
