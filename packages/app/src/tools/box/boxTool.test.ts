import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { labelPoint } from "../../canvas/geometry.ts";
import { sessionStore } from "../../session/store.ts";
import { toolStatus } from "../status.ts";
import { CANVAS_TOOLS } from "../registry.ts";

/* The Box tool (PRD #172 story 20): a click places a box in a room or outdoors beside an exterior Wall. */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  state().closeProject();
  state().openProject(sample);
  state().setTool("box");
  toolStatus.getState().clear();
});

const tool = () => CANVAS_TOOLS.box!;
const click = (point: { x: number; y: number }) => tool().pointerDown!({ point, scale: 0.1, alt: false });
const placed = () => state().plan!.boxes.filter((b) => /^box-\d+$/.test(b.id));
const levelOf = (spaceId: string) => state().plan!.spaces.find((s) => s.id === spaceId)!.levelId;

describe("the Box tool", () => {
  it("places a box in the room under the click, 30 cm below the ceiling", () => {
    const plan = state().plan!;
    const room = plan.spaces.find((s) => s.kind === "room" && s.name === "Living")!;
    if (room.kind !== "room") throw new Error("a room");
    state().setActiveLevel(room.levelId);
    const centre = labelPoint(room.polygon);
    click(centre);
    const box = placed()[0]!;
    expect(box.spaceId).toBe(room.id);
    const level = plan.levels.find((l) => l.id === room.levelId)!;
    expect(box.position.z).toBe(level.elevationMm + level.ceilingHeightMm - 300);
    // One undo step.
    state().undo();
    expect(placed()).toEqual([]);
  });

  it("places a box outdoors beside an exterior Wall, and refuses a click far from both", () => {
    const plan = state().plan!;
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor")!;
    state().setActiveLevel(levelOf(outdoor.id));
    // The leftmost vertical face of the Level is on the building's outside.
    const faces = plan.wallFaces.filter((f) => f.levelId === outdoor.levelId && f.a.x === f.b.x);
    const minX = Math.min(...faces.map((f) => f.a.x));
    const face = faces.find((f) => f.a.x === minX)!;
    click({ x: minX - 100, y: (face.a.y + face.b.y) / 2 });
    const box = placed()[0]!;
    expect(box.spaceId).toBe(outdoor.id);
    expect(box.position.x).toBeLessThan(minX);
    state().undo();
    click({ x: -1e6, y: -1e6 });
    expect(placed()).toEqual([]);
    expect(toolStatus.getState().refusal).toMatch(/Click in a room/);
  });

  it("puts an outdoor box outside the Wall for a click on its outer face or inside the Wall", () => {
    const plan = state().plan!;
    const outdoor = plan.spaces.find((s) => s.kind === "outdoor")!;
    state().setActiveLevel(levelOf(outdoor.id));
    const faces = plan.wallFaces.filter((f) => f.levelId === outdoor.levelId && f.a.x === f.b.x);
    const minX = Math.min(...faces.map((f) => f.a.x));
    const face = faces.find((f) => f.a.x === minX)!;
    const y = Math.round((face.a.y + face.b.y) / 2);
    // On the outer face's line, and 40 mm into the Wall: the box still goes 16 cm out from it.
    for (const x of [minX, minX + 40]) {
      click({ x, y });
      const box = placed()[0]!;
      expect(box.spaceId).toBe(outdoor.id);
      expect(box.position.x).toBe(minX - 160);
      state().undo();
    }
  });
});
