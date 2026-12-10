import {
  createMemoryFolder,
  createProjectFromSample,
  type Plan,
  type Project,
  type Warning,
} from "@wirepath/engine";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetView3d, view3dStore } from "../view3d/view3dStore.ts";
import { layoutStore, resetLayout } from "../workbench/layoutStore.ts";
import { createSessionStore } from "../session/store.ts";
import { activateWarning } from "./activate.ts";
import { warningEntries } from "./entries.ts";
import { WARNING_UI } from "./registry.ts";
import type { WarningUiRegistry } from "./types.ts";

let sample: Project;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

let store: ReturnType<typeof createSessionStore>;
beforeEach(() => {
  store = createSessionStore();
  store.getState().openProject(sample);
  store.getState().setViewport({ width: 800, height: 600 });
});

const plan = (): Plan => store.getState().plan!;
const entryOf = (objectIds: string[], ui: WarningUiRegistry = {}, ruleId = "x") => {
  const warning: Warning = { ruleId, severity: "warning", objectIds, message: "m" };
  return warningEntries(plan(), [warning], ui)[0]!;
};

describe("activateWarning", () => {
  it("goes to the Circuits page for a Meter Warning, which names no Circuit (#274)", () => {
    resetLayout();
    activateWarning(entryOf(["main"], WARNING_UI, "main-fuse-exceeded"), store);
    expect(layoutStore.getState().tab).toBe("circuits");
  });

  it("selects the Warning's objects and leaves the Select tool armed", () => {
    store.getState().setTool("opening");
    activateWarning(entryOf(["device-1"]), store);
    expect(store.getState().tool).toBe("select");
    expect(store.getState().selection).toEqual([{ kind: "device", id: "device-1" }]);
  });

  it("pans to the objects when they are off screen", () => {
    const before = store.getState().view;
    store.getState().panBy(100000, 0);
    // device-6 is the Kitchen's ceiling light.
    const light = plan().devices.find((d) => d.id === "device-6")!;
    if (light.mount !== "ceiling") throw new Error("device-6 is a ceiling device");
    activateWarning(entryOf(["device-6"]), store);
    const { view } = store.getState();
    expect(view.scale).toBe(before.scale);
    expect(view.x + light.position.x * view.scale).toBeCloseTo(400);
    expect(view.y + light.position.y * view.scale).toBeCloseTo(300);
  });

  it("switches to Attic mode for an Attic area's Warning", () => {
    activateWarning(entryOf(["attic-area-3"]), store);
    expect(store.getState().mode).toBe("attic");
    expect(store.getState().selection).toEqual([{ kind: "attic-area", id: "attic-area-3" }]);
  });

  it("goes back to Floor mode for a floor Warning raised from the attic", () => {
    store.getState().setMode("attic");
    activateWarning(entryOf(["device-1"]), store);
    expect(store.getState().mode).toBe("floor");
    expect(store.getState().selection).toEqual([{ kind: "device", id: "device-1" }]);
  });

  it("runs the rule's action instead of selecting and panning, after going to its Level and mode", () => {
    const action = vi.fn();
    store.getState().setMode("attic");
    store.getState().select([]);
    activateWarning(entryOf([], { x: { action } }), store);
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0]![1]).toBe(store.getState());
    expect(store.getState().mode).toBe("floor");
    expect(store.getState().selection).toEqual([]);
  });

  it("arms the Device tool for the missing main board", () => {
    activateWarning(entryOf([], WARNING_UI, "no-main-board"), store);
    expect(store.getState().tool).toBe("device");
  });
});

describe("activateWarning in 3D", () => {
  it("asks the 3D view to frame the selection when 3D is on", () => {
    resetView3d();
    const before = view3dStore.getState().frameRequest;
    activateWarning(entryOf(["device-1"]), store);
    expect(view3dStore.getState().frameRequest).toBe(before + 1);
    expect(view3dStore.getState().frameRoof).toBeNull();
    view3dStore.getState().setLayout("plan");
    activateWarning(entryOf(["device-1"]), store);
    expect(view3dStore.getState().frameRequest).toBe(before + 1);
    resetView3d();
  });

  it("rule 12 shows the roof and frames the Level's roof", () => {
    resetView3d();
    const levelId = plan().levels[0]!.id;
    view3dStore.getState().setRoof(false);
    view3dStore.getState().setUpTo(levelId);
    activateWarning(entryOf([levelId], WARNING_UI, "roof-too-steep"), store);
    const v = view3dStore.getState();
    expect(v.roof).toBe(true);
    expect(v.upTo).toBeNull();
    expect(v.frameRoof).toBe(levelId);
    resetView3d();
  });

  it("rule 12 leaves the 3D settings alone when the 3D panel is off", () => {
    resetView3d();
    const levelId = plan().levels[0]!.id;
    view3dStore.getState().setLayout("plan");
    view3dStore.getState().setRoof(false);
    view3dStore.getState().setUpTo(levelId);
    const frames = view3dStore.getState().frameRequest;
    activateWarning(entryOf([levelId], WARNING_UI, "roof-too-steep"), store);
    const v = view3dStore.getState();
    expect(v.roof).toBe(false);
    expect(v.upTo).toBe(levelId);
    expect(v.frameRequest).toBe(frames);
    resetView3d();
  });
});
