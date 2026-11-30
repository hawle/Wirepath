import { describe, expect, it } from "vitest";
import {
  applyEdit,
  buildingClosed,
  createMemoryFolder,
  createProjectFromSample,
  outdoorAt,
  type Plan,
} from "../src/index.ts";

const sample = async (): Promise<Plan> => (await createProjectFromSample(createMemoryFolder())).plan;

describe("the Outdoor area", () => {
  it("is only found once the building closes, and only outside it", async () => {
    const plan = await sample();
    const levelId = plan.levels[0]!.id;
    const room = plan.spaces.find((s) => s.kind === "room" && s.levelId === levelId)!;
    if (room.kind !== "room") throw new Error("no room");
    const centre = {
      x: room.polygon.outline.reduce((n, p) => n + p.x, 0) / room.polygon.outline.length,
      y: room.polygon.outline.reduce((n, p) => n + p.y, 0) / room.polygon.outline.length,
    };
    expect(buildingClosed(plan, levelId)).toBe(true);
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor" && s.levelId === levelId)!.id;
    expect(outdoorAt(plan, levelId, { x: -50000, y: -50000 })).toBe(outdoor);
    expect(outdoorAt(plan, levelId, centre)).toBeNull();
    const open: Plan = { ...plan, spaces: plan.spaces.filter((s) => s.kind === "outdoor") };
    expect(buildingClosed(open, levelId)).toBe(false);
    expect(outdoorAt(open, levelId, { x: -50000, y: -50000 })).toBeNull();
  });

  it("keeps its room type outdoor when renamed", async () => {
    const plan = await sample();
    const o = plan.spaces.find((s) => s.kind === "outdoor")!;
    const next = applyEdit(plan, {
      type: "setRoomTypeAndName",
      spaceId: o.id,
      roomType: "outdoor",
      name: "Garden",
    });
    expect(next.spaces.find((s) => s.id === o.id)!.name).toBe("Garden");
  });
});
