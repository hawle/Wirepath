import { applyEdit, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import { describe, expect, it } from "vitest";
import { roomSplitOf } from "./roomSplit.ts";

const p = (x: number, y: number) => ({ x, y });

/** Two Levels with the same 6 x 4 m walls, each with one room in the same place. */
async function twoLevels(): Promise<Plan> {
  const project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  project.addLevel({ name: "First floor", elevationMm: 2800, ceilingHeightMm: 2700 });
  const corners = [p(0, 0), p(6000, 0), p(6000, 4000), p(0, 4000)];
  const level = (levelId: string, name: string) =>
    [
      {
        type: "addWallFaces",
        levelId,
        faces: corners.map((a, i) => ({ a, b: corners[(i + 1) % 4]! })),
      },
      { type: "addRoom", levelId, point: p(1000, 1000), name, roomType: "other" },
    ] as const;
  return applyEdit(project.plan, {
    type: "batch",
    edits: [...level("level-1", "Ground room"), ...level("level-2", "Upper room")],
  });
}

describe("roomSplitOf", () => {
  it("names the room the divider cut, not a room of another Level in the same place", async () => {
    const before = await twoLevels();
    // A divider on the first floor cuts "Upper room" in two (a small part at the top right).
    const edit = { levelId: "level-2", polyline: [p(2500, 0), p(2500, 2500), p(6000, 2500)] };
    const after = applyEdit(before, { type: "addRoomDivider", ...edit });

    const split = roomSplitOf(before, after, edit);

    expect(split?.name).toBe("Upper room");
    expect(split?.parts).toHaveLength(2);
  });
});
