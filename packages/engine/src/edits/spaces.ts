import { RoomType, type Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";

type RoomType = Plan["spaces"][number]["roomType"];

export const spaceEdits = {
  /**
   * Set a room's Room type and name. The Outdoor area can be renamed, but its type stays
   * `outdoor`. Suggesting and numbering names is the caller's job; this sets what it is given.
   */
  setRoomTypeAndName(
    plan: Plan,
    { spaceId, roomType, name }: { spaceId: string; roomType: RoomType; name: string },
  ): Plan {
    const space = plan.spaces.find((s) => s.id === spaceId);
    if (space === undefined) throw new EditError(`space ${spaceId} does not exist`);
    if (!RoomType.safeParse(roomType).success) throw new EditError(`unknown room type: ${roomType}`);
    if (space.kind === "outdoor" && roomType !== "outdoor") {
      throw new EditError(`the Outdoor area ${spaceId} keeps the room type outdoor`);
    }
    const updated = { ...space, roomType, name } as typeof space;
    return { ...plan, spaces: plan.spaces.map((s) => (s === space ? updated : s)) };
  },
} satisfies EditHandlers;
