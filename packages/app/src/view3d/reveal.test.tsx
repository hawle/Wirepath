import { createMemoryFolder, createProjectFromSample } from "@wirepath/engine";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { selectFrom3d, useWidenOnSelect, widenFor } from "./reveal.ts";
import { resetView3d, view3dStore } from "./view3dStore.ts";

const P = (x: number, y: number) => ({ x, y });
const state = () => sessionStore.getState();

/** The sample house with a second Level on top, holding one Wall face and one trunk Attic area. */
async function twoLevels() {
  state().closeProject();
  state().openProject(await createProjectFromSample(createMemoryFolder()));
  state().addLevelAbove();
  const top = state().plan!.levels.at(-1)!.id;
  expect(
    state().applyEdit({ type: "addWallFaces", levelId: top, faces: [{ a: P(0, 0), b: P(3000, 0) }] }),
  ).toBe(null);
  expect(
    state().applyEdit({
      type: "addAtticArea",
      levelId: top,
      kind: "trunk",
      polygon: [P(0, 0), P(1000, 0), P(1000, 1000)],
    }),
  ).toBe(null);
  const plan = state().plan!;
  return {
    ground: plan.levels[0]!.id,
    top,
    face: plan.wallFaces.find((f) => f.levelId === top)!.id,
    area: plan.atticAreas.find((a) => a.levelId === top)!.id,
  };
}

beforeEach(() => resetView3d());

describe("widenFor", () => {
  it("widens Show Levels up to … to the selected object's Level, never narrows", async () => {
    const { ground, top, face } = await twoLevels();
    const plan = state().plan!;
    const wide = { upTo: null, roof: false };
    expect(widenFor(plan, [{ kind: "face", id: face }], wide)).toEqual(wide);
    expect(widenFor(plan, [{ kind: "face", id: face }], { upTo: ground, roof: true })).toEqual({
      upTo: top,
      roof: true,
    });
    expect(widenFor(plan, [], { upTo: ground, roof: true }).upTo).toBe(ground);
    expect(widenFor(plan, [{ kind: "face", id: face }], { upTo: "gone", roof: true }).upTo).toBe("gone");
  });

  it("turns the Roof on for an Attic area", async () => {
    const { area } = await twoLevels();
    expect(widenFor(state().plan!, [{ kind: "attic-area", id: area }], { upTo: null, roof: false })).toEqual({
      upTo: null,
      roof: true,
    });
  });
});

describe("selecting a hidden object", () => {
  it("widens from 2D or a Warning row, keeps the setting after deselecting, and ignores picks made in 3D", async () => {
    const { ground, top, face, area } = await twoLevels();
    renderHook(() => useWidenOnSelect());
    view3dStore.setState({ upTo: ground, roof: false });
    act(() => state().select([{ kind: "face", id: face }]));
    expect(view3dStore.getState()).toMatchObject({ upTo: top, roof: false });
    act(() => state().clearSelection());
    expect(view3dStore.getState().upTo).toBe(top);

    view3dStore.setState({ upTo: ground, roof: false });
    act(() => state().select([{ kind: "attic-area", id: area }]));
    expect(view3dStore.getState()).toMatchObject({ upTo: top, roof: true });

    view3dStore.setState({ upTo: ground, roof: false });
    act(() => selectFrom3d([{ kind: "face", id: face }]));
    expect(state().selection).toEqual([{ kind: "face", id: face }]);
    expect(view3dStore.getState()).toMatchObject({ upTo: ground, roof: false });
  });

  it("a pick in 3D disarms an armed tool first", async () => {
    const { face } = await twoLevels();
    act(() => state().setTool("wallFace"));
    expect(state().tool).not.toBe("select");
    act(() => selectFrom3d([{ kind: "face", id: face }]));
    expect(state().tool).toBe("select");
    expect(state().selection).toHaveLength(1);
  });
});
