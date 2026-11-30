import { roomNameCounter, type Edit, type Plan } from "@wirepath/engine";
import { t } from "../messages/t.ts";
import type { Point } from "../view/matrix.ts";

/*
 * Suggested room names (docs/reference/room-types.md): the name is the Room type's label, with a
 * number only when the type repeats ("Bedroom 1", "Bedroom 2"). Numbers are counters kept in the
 * Plan (the engine's `room-name:<type>` counter), so deleting a room renumbers nothing and a
 * number is never suggested twice. A name the user typed is never renamed.
 */

export type RoomType = Plan["spaces"][number]["roomType"];

/** The Room types a room can have, in picker order; `outdoor` belongs to the Outdoor area. */
export const ROOM_TYPES: readonly Exclude<RoomType, "outdoor">[] = [
  "kitchen",
  "dining",
  "living",
  "bedroom",
  "bathroom",
  "wc",
  "hallway",
  "stairs",
  "pantry",
  "office",
  "utility",
  "laundry",
  "closet",
  "workshop",
  "garage",
  "shed",
  "other",
];

export const roomTypeLabel = (roomType: RoomType): string => t(`roomType.${roomType}`);

/** Whether `name` is a name suggested for the type: its label, maybe with a number. */
function isSuggested(name: string, roomType: RoomType): boolean {
  const label = roomTypeLabel(roomType);
  return name === label || (name.startsWith(`${label} `) && /^\d+$/.test(name.slice(label.length + 1)));
}

interface Suggestion {
  name: string;
  /** The number in the name, recorded in the type's counter. */
  nameNumber?: number;
  /** Renames the first room of the type ("Bedroom" to "Bedroom 1") once the type repeats. */
  renames: Edit[];
}

/** The name for a room (other than `spaceId`) that gets the type now. */
function suggest(plan: Plan, roomType: RoomType, spaceId?: string): Suggestion {
  const label = roomTypeLabel(roomType);
  const others = plan.spaces.filter((s) => s.kind === "room" && s.roomType === roomType && s.id !== spaceId);
  if (others.length === 0) return { name: label, renames: [] };
  const issued = plan.counters[roomNameCounter(roomType)] ?? 0;
  const renames: Edit[] = [];
  if (issued === 0) {
    // The first room of the type holds number 1 from now on.
    const first = others.find((s) => s.name === label);
    if (first !== undefined) {
      renames.push({
        type: "setRoomTypeAndName",
        spaceId: first.id,
        roomType,
        name: `${label} 1`,
        nameNumber: 1,
      });
    }
  }
  const nameNumber = Math.max(issued, 1) + 1;
  return { name: `${label} ${nameNumber}`, nameNumber, renames };
}

const batch = (edits: Edit[]): Edit => (edits.length === 1 ? edits[0]! : { type: "batch", edits });

/** The edit that makes a room around `point`: of type `other`, with its suggested name. */
export function makeRoomEdit(plan: Plan, levelId: string, point: Point): Edit {
  const { name, nameNumber, renames } = suggest(plan, "other");
  return batch([
    ...renames,
    { type: "addRoom", levelId, point, name, ...(nameNumber === undefined ? {} : { nameNumber }) },
  ]);
}

/**
 * The edit that gives a room another Room type. A suggested name follows the type (numbered when
 * it repeats); a typed name stays. Null when the type is already that.
 */
export function roomTypeEdit(plan: Plan, spaceId: string, roomType: RoomType): Edit | null {
  const space = plan.spaces.find((s) => s.id === spaceId);
  if (space === undefined || space.roomType === roomType) return null;
  if (!isSuggested(space.name, space.roomType)) {
    return { type: "setRoomTypeAndName", spaceId, roomType, name: space.name };
  }
  const { name, nameNumber, renames } = suggest(plan, roomType, spaceId);
  return batch([
    ...renames,
    {
      type: "setRoomTypeAndName",
      spaceId,
      roomType,
      name,
      ...(nameNumber === undefined ? {} : { nameNumber }),
    },
  ]);
}
