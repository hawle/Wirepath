import { nextId } from "../ids.ts";
import { assignDeviceSpaces } from "../devices.ts";
import { pointInside, regionContains, roomAt, roomLoopAt } from "../rooms.ts";
import { RoomType, type Plan } from "../schema.ts";
import { EditError, requireLevel, type EditHandlers } from "./common.ts";

type RoomType = Plan["spaces"][number]["roomType"];
type Pt = { x: number; y: number };

/**
 * The counter of the numbers in suggested room names, per Room type: "Bedroom 2" issued number 2
 * of `bedroom`. Like an ID counter it never goes down, so a number is never suggested twice.
 */
export const roomNameCounter = (roomType: string) => `room-name:${roomType}`;

/** The counters with a suggested name's number recorded, when one is given. */
function countName(plan: Plan, roomType: RoomType, nameNumber: number | undefined): Plan["counters"] {
  if (nameNumber === undefined) return plan.counters;
  if (!Number.isInteger(nameNumber) || nameNumber < 1) {
    throw new EditError("a name number is a whole number from 1");
  }
  const key = roomNameCounter(roomType);
  if ((plan.counters[key] ?? 0) >= nameNumber) return plan.counters;
  return { ...plan.counters, [key]: nameNumber };
}

function requireRoomType(roomType: RoomType) {
  if (!RoomType.safeParse(roomType).success) throw new EditError(`unknown room type: ${roomType}`);
}

export const spaceEdits = {
  /**
   * Make a room of the smallest closed loop of inner Wall faces and Room dividers around `point`
   * (see rooms.ts), with the next `space-<n>` ID. Refused inside a Wall band, where no loop
   * closes, and where a room already is: rooms on one Level never overlap. The Room type defaults
   * to `other`; `nameNumber` is the number of a suggested name (see `setRoomTypeAndName`).
   */
  addRoom(
    plan: Plan,
    {
      levelId,
      point,
      name,
      roomType = "other",
      nameNumber,
    }: { levelId: string; point: Pt; name: string; roomType?: RoomType; nameNumber?: number },
  ): Plan {
    requireLevel(plan, levelId);
    requireRoomType(roomType);
    if (roomType === "outdoor") throw new EditError("only the Outdoor area has the room type outdoor");
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new EditError("a room needs a point inside it");
    }
    const loop = roomLoopAt(plan, levelId, point);
    if (loop.kind === "wall") {
      throw new EditError("Inside a Wall: the gap between its two faces is never a room");
    }
    if (loop.kind === "open") throw new EditError("Not enclosed: close the gap or draw a Room divider");
    const taken =
      roomAt(plan, levelId, point) ??
      plan.spaces.find(
        (s) =>
          s.levelId === levelId && s.kind === "room" && regionContains(loop.region, pointInside(s.polygon)),
      )?.id;
    if (taken != null) throw new EditError(`there is a room here already: ${taken}`);
    const counters = { ...countName(plan, roomType, nameNumber) };
    const room = {
      id: nextId(counters, "space"),
      levelId,
      kind: "room" as const,
      roomType,
      name,
      polygon: loop.region,
    };
    return assignDeviceSpaces({ ...plan, counters, spaces: [...plan.spaces, room] });
  },

  /**
   * Set a room's Room type and name. The Outdoor area can be renamed, but its type stays
   * `outdoor`. Suggesting and numbering names is the caller's job; this sets what it is given.
   * When the name is a suggested one with a number ("Bedroom 2"), `nameNumber` records that
   * number in the type's counter, so it is never suggested again.
   */
  setRoomTypeAndName(
    plan: Plan,
    {
      spaceId,
      roomType,
      name,
      nameNumber,
    }: { spaceId: string; roomType: RoomType; name: string; nameNumber?: number },
  ): Plan {
    const space = plan.spaces.find((s) => s.id === spaceId);
    if (space === undefined) throw new EditError(`space ${spaceId} does not exist`);
    requireRoomType(roomType);
    if (space.kind === "outdoor" && roomType !== "outdoor") {
      throw new EditError(`the Outdoor area ${spaceId} keeps the room type outdoor`);
    }
    const updated = { ...space, roomType, name } as typeof space;
    const counters = countName(plan, roomType, nameNumber);
    return { ...plan, counters, spaces: plan.spaces.map((s) => (s === space ? updated : s)) };
  },
} satisfies EditHandlers;
