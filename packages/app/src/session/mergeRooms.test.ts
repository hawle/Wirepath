import {
  applyEdit,
  createMemoryFolder,
  createProject,
  type Edit,
  type Plan,
  type Project,
} from "@wirepath/engine";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createSessionStore } from "./store.ts";

const p = (x: number, y: number) => ({ x, y });

/** A 6 x 4 m room split by a Room divider at x = 4000: Kitchen (space-2) and Kitchen 2 (space-3). */
let project: Project;
beforeAll(async () => {
  project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
  const corners = [p(0, 0), p(6000, 0), p(6000, 4000), p(0, 4000)];
  project.setPlan(
    applyEdit(project.plan, {
      type: "batch",
      edits: [
        {
          type: "addWallFaces",
          levelId: "level-1",
          faces: corners.map((a, i) => ({ a, b: corners[(i + 1) % 4]! })),
        },
        { type: "addRoom", levelId: "level-1", point: p(1000, 1000), name: "Kitchen", roomType: "kitchen" },
        { type: "addRoomDivider", levelId: "level-1", polyline: [p(4000, 0), p(4000, 4000)] },
      ],
    }),
  );
});

let store: ReturnType<typeof createSessionStore>;
beforeEach(() => {
  store = createSessionStore();
  store.getState().openProject(project);
});
const get = () => store.getState();
const roomIds = (plan: Plan | null) => plan!.spaces.filter((s) => s.kind === "room").map((s) => s.id);
const deleteDivider: Edit = { type: "deleteRoomDividers", dividerIds: ["room-divider-1"] };

describe("an edit that would merge two rooms", () => {
  it("waits for the user's choice instead of committing", () => {
    expect(get().applyEdit(deleteDivider)).toBeNull();

    expect(get().pendingMerge).toEqual({ levelId: "level-1", spaceIds: ["space-2", "space-3"] });
    expect(get().plan!.roomDividers).toEqual([]);
    expect(get().canUndo).toBe(false);
  });

  it("cancel reverts the whole gesture and adds nothing to the undo stack", () => {
    get().applyEdit(deleteDivider);
    get().cancelMerge();

    expect(get().pendingMerge).toBeNull();
    expect(get().plan).toBe(project.plan);
    expect(get().canUndo).toBe(false);
  });

  it("confirming keeps the chosen room and is one undo step with the edit", () => {
    get().applyEdit(deleteDivider);
    get().confirmMerge("space-3");

    expect(get().pendingMerge).toBeNull();
    expect(roomIds(get().plan)).toEqual(["space-3"]);
    expect(get().plan!.roomDividers).toEqual([]);
    get().undo();
    expect(roomIds(get().plan)).toEqual(["space-2", "space-3"]);
    expect(get().plan!.roomDividers).toHaveLength(1);
    expect(get().canUndo).toBe(false);
  });

  it("asks at the end of a drawn gesture too, not while it is previewed", () => {
    const deleted = applyEdit(project.plan, deleteDivider);
    get().beginGesture();
    get().previewPlan(deleted);
    expect(get().pendingMerge).toBeNull();
    get().endGesture();
    expect(get().pendingMerge).not.toBeNull();
    get().cancelMerge();
    expect(get().plan).toBe(project.plan);
  });

  it("asks nothing for an edit that merges no rooms", () => {
    get().applyEdit({ type: "setRoomTypeAndName", spaceId: "space-2", roomType: "dining", name: "Dining" });
    expect(get().pendingMerge).toBeNull();
    expect(get().canUndo).toBe(true);
  });
});
