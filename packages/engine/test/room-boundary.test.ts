import { describe, expect, it } from "vitest";
import { applyEdit, createMemoryFolder, createProject, roomBoundary, type Plan } from "../src/index.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
const loop = (...pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));

/**
 * Two rooms side by side: A (200–3900) and B (4100–7800) inside one outer loop, a 200 mm
 * partition between them. Faces 1–4 the outside, 5–8 room A, 9–12 room B. A Room divider then
 * splits B at x 6000.
 */
async function twoRooms(): Promise<Plan> {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, { type: "addLevel", level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 } });
  const levelId = "level-1";
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(0, 0), P(8000, 0), P(8000, 4000), P(0, 4000)),
  });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(200, 200), P(3900, 200), P(3900, 3800), P(200, 3800)),
  });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId,
    faces: loop(P(4100, 200), P(7800, 200), P(7800, 3800), P(4100, 3800)),
  });
  p = applyEdit(p, { type: "addRoom", levelId, point: P(2000, 2000), name: "A" });
  p = applyEdit(p, { type: "addRoom", levelId, point: P(5000, 2000), name: "B" });
  return applyEdit(p, { type: "addRoomDivider", levelId, polyline: [P(6000, 200), P(6000, 3800)] });
}

const room = (plan: Plan, name: string) =>
  plan.spaces.find((s) => s.kind !== "outdoor" && s.name === name)!.id;
const wallWith = (plan: Plan, faceId: string) =>
  plan.walls.find((w) => w.faceIds.includes(faceId as never))!.id;

describe("roomBoundary", () => {
  it("names the Wall faces, Walls and Room dividers along a room's outline", async () => {
    const plan = await twoRooms();
    const a = roomBoundary(plan, room(plan, "A"));
    expect([...a.faceIds].sort()).toEqual(["wall-face-5", "wall-face-6", "wall-face-7", "wall-face-8"]);
    expect(a.wallIds.has(wallWith(plan, "wall-face-6"))).toBe(true); // the partition
    expect(a.wallIds.has(wallWith(plan, "wall-face-10"))).toBe(false); // B's far east Wall
    expect(a.dividerIds.size).toBe(0);
    const b = roomBoundary(plan, room(plan, "B"));
    expect([...b.dividerIds]).toEqual([plan.roomDividers[0]!.id]);
    expect(b.faceIds.has("wall-face-10")).toBe(false); // beyond the divider
    expect(b.wallIds.has(wallWith(plan, "wall-face-6"))).toBe(true);
  });

  it("is empty for the Outdoor area and for a Space that is gone", async () => {
    const plan = await twoRooms();
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor")!.id;
    for (const id of [outdoor, "space-gone"]) {
      const none = roomBoundary(plan, id);
      expect([none.faceIds.size, none.wallIds.size, none.dividerIds.size]).toEqual([0, 0, 0]);
    }
  });
});
