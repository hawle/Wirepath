import {
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  type Plan,
  type Project,
} from "@wirepath/engine";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sortedLevels } from "./levels.ts";
import { createSessionStore } from "./store.ts";

let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

let store: ReturnType<typeof createSessionStore>;
beforeEach(() => {
  store = createSessionStore();
});

const get = () => store.getState();

/** The sample with an extra Level above its only one. */
const twoLevels = (): Plan => ({
  ...sample.plan,
  levels: [
    ...sample.plan.levels,
    { id: "level-2", name: "First floor", elevationMm: 2700, ceilingHeightMm: 2700, atticCablePlaneMm: 2950 },
  ],
});

describe("opening a project", () => {
  it("shows the Plan on the lowest Level, floor mode, select tool, nothing selected", () => {
    get().openProject(sample);
    expect(get().plan).toBe(sample.plan);
    expect(get().activeLevelId).toBe("level-1");
    expect(get().mode).toBe("floor");
    expect(get().tool).toBe("select");
    expect(get().selection).toEqual([]);
    expect(get().canUndo).toBe(false);
  });

  it("has no Plan before one is opened, and none after closing", () => {
    expect(get().plan).toBeNull();
    get().openProject(sample);
    get().closeProject();
    expect(get().plan).toBeNull();
    expect(get().project).toBeNull();
  });

  it("fits the view to the Level once the canvas has a size", () => {
    get().openProject(sample);
    get().setViewport({ width: 1000, height: 800 });
    // 18.1 m x 9.3 m (the Wall faces of the sample, the Garage included) inside 1000 x 800 with 48 px padding: the width limits
    expect(get().view.scale).toBeCloseTo((1000 - 96) / 18097);
  });

  it("keeps the zoom and the plan point at the centre when the canvas is resized", () => {
    get().openProject(sample);
    get().setViewport({ width: 1000, height: 800 });
    get().zoomBy(1.5);
    const before = get().view;
    const centre = { x: (500 - before.x) / before.scale, y: (400 - before.y) / before.scale };
    // The split divider moves: the 2D panel narrows to 600 px.
    get().setViewport({ width: 600, height: 800 });
    const after = get().view;
    expect(after.scale).toBe(before.scale);
    expect((300 - after.x) / after.scale).toBeCloseTo(centre.x);
    expect((400 - after.y) / after.scale).toBeCloseTo(centre.y);
  });

  it("does not jump when the 2D panel goes away (3D only) and comes back at another width", () => {
    get().openProject(sample);
    get().setViewport({ width: 1000, height: 800 });
    get().zoomBy(1.5);
    const before = get().view;
    // The canvas ignores a zero-width box and unmounts; on return it reports its new width.
    get().setViewport({ width: 600, height: 800 });
    get().setViewport({ width: 1000, height: 800 });
    const after = get().view;
    expect(after.scale).toBe(before.scale);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("starts an empty Level at the origin when it has nothing drawn", async () => {
    const project = await createProject(createMemoryFolder(), { name: "Empty" });
    project.addLevel({ name: "Ground floor", elevationMm: 0, ceilingHeightMm: 2700 });
    get().openProject(project);
    get().setViewport({ width: 1000, height: 800 });
    expect(get().view.x).toBe(500);
    expect(get().view.y).toBe(400);
  });
});

describe("the Plan stack", () => {
  beforeEach(() => get().openProject(sample));

  it("undoes and redoes a committed Plan", () => {
    const edited = { ...sample.plan, name: "Edited" };
    get().commitPlan(edited);
    expect(get().plan?.name).toBe("Edited");
    expect(get().canUndo).toBe(true);
    get().undo();
    expect(get().plan?.name).toBe("Sample house");
    expect(get().canRedo).toBe(true);
    get().redo();
    expect(get().plan?.name).toBe("Edited");
  });

  it("makes one step of a whole gesture", () => {
    get().beginGesture();
    get().previewPlan({ ...sample.plan, name: "one" });
    get().previewPlan({ ...sample.plan, name: "two" });
    get().endGesture();
    get().undo();
    expect(get().plan?.name).toBe("Sample house");
    expect(get().canUndo).toBe(false);
  });

  it("never undoes the view", () => {
    get().setViewport({ width: 1000, height: 800 });
    get().commitPlan({ ...sample.plan, name: "Edited" });
    get().zoomBy(2);
    const zoomed = get().view;
    get().undo();
    expect(get().view).toEqual(zoomed);
  });

  it("drops a selected object that an undo removes", () => {
    const withoutDevice = { ...sample.plan, devices: sample.plan.devices.slice(1) };
    const id = sample.plan.devices[0]!.id;
    get().commitPlan(withoutDevice);
    get().select([{ kind: "device", id }]);
    get().undo();
    expect(get().selection).toEqual([{ kind: "device", id }]);
    get().redo();
    expect(get().selection).toEqual([]);
  });
});

describe("tools and mode", () => {
  beforeEach(() => get().openProject(sample));

  it("arms a tool", () => {
    get().setTool("wallFace");
    expect(get().tool).toBe("wallFace");
  });

  it("goes back to Select when the mode changes", () => {
    get().setTool("wallFace");
    get().setMode("attic");
    expect(get().mode).toBe("attic");
    expect(get().tool).toBe("select");
  });

  it("refuses a tool the mode does not have", () => {
    get().setMode("attic");
    get().setTool("wallFace");
    expect(get().tool).toBe("select");
    get().setTool("trunk");
    expect(get().tool).toBe("trunk");
  });

  it("disarms on Escape, then clears the selection", () => {
    get().setTool("opening");
    get().select([{ kind: "face", id: "wall-face-1" }]);
    get().cancel();
    expect(get().tool).toBe("select");
    expect(get().selection).toHaveLength(1);
    get().cancel();
    expect(get().selection).toEqual([]);
  });

  it("clears the selection when another tool is armed", () => {
    get().select([{ kind: "face", id: "wall-face-1" }]);
    get().setTool("pan");
    expect(get().selection).toEqual([]);
  });
});

describe("applying an edit", () => {
  beforeEach(() => get().openProject(sample));

  it("goes through the engine and is one undo step", () => {
    expect(get().applyEdit({ type: "setPreferences", preferences: { lengthUnit: "cm" } })).toBeNull();
    expect(get().plan?.preferences.lengthUnit).toBe("cm");
    get().undo();
    expect(get().plan?.preferences.lengthUnit).toBe(sample.plan.preferences.lengthUnit);
  });

  it("returns the reason and leaves the Plan and the history alone when the engine refuses", () => {
    const before = get().plan;
    expect(get().applyEdit({ type: "removeLevel", levelId: "level-9" })).toBe("level level-9 does not exist");
    expect(get().plan).toBe(before);
    expect(get().canUndo).toBe(false);
  });
});

describe("a Device group", () => {
  beforeEach(() => get().openProject(sample));

  /** Put a socket beside the sample's first wall socket: the two form a Device group. */
  const groupPair = () => {
    const socket = get().plan!.devices.find((d) => d.type === "socket" && d.mount === "wall")!;
    if (socket.mount === "ceiling") throw new Error("unreachable");
    const refusal = get().applyEdit({
      type: "addDevice",
      deviceType: "socket",
      mount: "wall",
      wallFaceId: socket.wallFaceId,
      offsetMm: socket.offsetMm,
      groupWith: socket.id,
    });
    expect(refusal).toBeNull();
    return get().plan!.deviceGroups[0]!;
  };

  it("is selected whole when one member is", () => {
    const group = groupPair();
    get().select([{ kind: "device", id: group.deviceIds[1]! }]);
    expect(
      get()
        .selection.map((i) => i.id)
        .sort(),
    ).toEqual([...group.deviceIds].sort());
  });

  it("goes with undo and comes back with redo", () => {
    const group = groupPair();
    get().undo();
    expect(get().plan!.deviceGroups).toEqual([]);
    get().redo();
    expect(get().plan!.deviceGroups).toEqual([group]);
  });
});

describe("adding a Level above", () => {
  beforeEach(() => get().openProject(sample));

  it("puts a Level on top of the top Level, makes it the active one, in one undo step", () => {
    const top = sample.plan.levels[0]!;
    get().addLevelAbove();
    const levels = sortedLevels(get().plan!);
    expect(levels).toHaveLength(2);
    expect(levels[1]).toMatchObject({
      name: "Level 2",
      elevationMm: top.elevationMm + top.ceilingHeightMm,
      ceilingHeightMm: top.ceilingHeightMm,
    });
    expect(get().activeLevelId).toBe(levels[1]!.id);
    expect(get().mode).toBe("floor");
    get().undo();
    expect(get().plan?.levels).toHaveLength(1);
  });

  it("leaves the attic mode, as the roof now belongs to the new top Level", () => {
    get().setMode("attic");
    get().addLevelAbove();
    expect(get().mode).toBe("floor");
    expect(
      get()
        .plan!.levels.filter((l) => l.roof !== undefined)
        .map((l) => l.id),
    ).toEqual([get().activeLevelId]);
  });
});

describe("removing a Level", () => {
  it("falls back to the lowest Level when the active one is removed, in one undo step", () => {
    get().openProject({ ...sample, plan: twoLevels() });
    get().setActiveLevel("level-2");
    expect(get().applyEdit({ type: "removeLevel", levelId: "level-2" })).toBeNull();
    expect(get().activeLevelId).toBe("level-1");
    get().undo();
    expect(get().plan?.levels).toHaveLength(2);
  });
});

describe("stepping through Levels", () => {
  beforeEach(() => get().openProject({ ...sample, plan: twoLevels() }));

  it("goes up through the Levels, then into the attic above the top one", () => {
    get().stepLevel(1);
    expect(get().activeLevelId).toBe("level-2");
    expect(get().mode).toBe("floor");
    get().stepLevel(1);
    expect(get().activeLevelId).toBe("level-2");
    expect(get().mode).toBe("attic");
    get().stepLevel(1);
    expect(get().mode).toBe("attic");
  });

  it("goes back down from the attic and stops at the lowest Level", () => {
    get().stepLevel(1);
    get().stepLevel(1);
    get().stepLevel(-1);
    expect(get().mode).toBe("floor");
    expect(get().activeLevelId).toBe("level-2");
    get().stepLevel(-1);
    expect(get().activeLevelId).toBe("level-1");
    get().stepLevel(-1);
    expect(get().activeLevelId).toBe("level-1");
  });

  it("leaves the attic when another Level is chosen", () => {
    get().setMode("attic");
    get().setActiveLevel("level-1");
    expect(get().mode).toBe("floor");
  });

  it("offers the attic only on the top Level", () => {
    get().setActiveLevel("level-1");
    get().setMode("attic");
    expect(get().mode).toBe("floor");
  });
});

describe("the view", () => {
  beforeEach(() => {
    get().openProject(sample);
    get().setViewport({ width: 1000, height: 800 });
  });

  it("pans, zooms about the middle of the canvas, and fits", () => {
    const fitted = get().view;
    get().panBy(30, -10);
    expect(get().view.x).toBe(fitted.x + 30);
    get().fit();
    expect(get().view).toEqual(fitted);
    const centre = { x: 500, y: 400 };
    get().zoomBy(2);
    expect(get().view.scale).toBeCloseTo(fitted.scale * 2);
    // the plan point at the centre has not moved
    const before = (centre.x - fitted.x) / fitted.scale;
    expect((centre.x - get().view.x) / get().view.scale).toBeCloseTo(before);
  });

  it("zooms about a given screen point, which stays where it is", () => {
    const anchor = { x: 250, y: 200 };
    const { scale, x, y } = get().view;
    get().zoomAt(anchor, 2);
    const after = get().view;
    expect(after.scale).toBeCloseTo(scale * 2);
    expect((anchor.x - after.x) / after.scale).toBeCloseTo((anchor.x - x) / scale);
    expect((anchor.y - after.y) / after.scale).toBeCloseTo((anchor.y - y) / scale);
  });
});

describe("reveal", () => {
  it("pans to a point that is off screen and leaves an on-screen point alone", () => {
    get().openProject(sample);
    get().setViewport({ width: 800, height: 600 });
    const fitted = get().view;
    get().reveal({ x: -3000, y: -3000 });
    expect(get().view).toBe(fitted);
    get().reveal({ x: 500000, y: 4500 });
    expect(get().view.scale).toBe(fitted.scale);
    expect(get().view.x + 500000 * fitted.scale).toBeCloseTo(400);
  });

  it("does nothing before the canvas has a size", () => {
    get().openProject(sample);
    const before = get().view;
    get().reveal({ x: 500000, y: 0 });
    expect(get().view).toBe(before);
  });
});
