import type { Warning } from "../derived.ts";
import { roomsNotEnclosed } from "../rooms.ts";
import type { Plan } from "../schema.ts";

/**
 * A room whose loop of inner Wall faces and Room dividers no longer closes (or now runs into
 * another room's) keeps its last outline (see `retraceRooms`); each such room is a Warning.
 */
export function roomNotEnclosed(plan: Plan): Warning[] {
  const names = new Map(plan.spaces.map((s) => [s.id, s.name]));
  return roomsNotEnclosed(plan).map((id) => ({
    ruleId: "room-not-enclosed",
    severity: "warning" as const,
    objectIds: [id],
    params: { name: names.get(id)! },
    message: `${names.get(id)!} is not enclosed`,
  }));
}
