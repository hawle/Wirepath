import { describe, expect, it } from "vitest";
import {
  applyEdit,
  createMemoryFolder,
  createProject,
  createProjectFromSample,
  alignUnderlayBlocker,
  EditError,
  mmPerPixel,
} from "../src/index.ts";
import { deepFreeze } from "./helpers.ts";

const sample = async () => deepFreeze((await createProjectFromSample(createMemoryFolder())).plan);

describe("Underlay edits", () => {
  it("changes the opacity and the placement of an Underlay and nothing else", async () => {
    const plan = await sample();

    const faded = applyEdit(plan, {
      type: "updateUnderlay",
      levelId: "level-1",
      changes: { opacity: 0.25 },
    });
    const moved = applyEdit(faded, {
      type: "updateUnderlay",
      levelId: "level-1",
      changes: { offset: { x: 100, y: -200 } },
    });

    expect(faded.underlays[0]).toEqual({ ...plan.underlays[0], opacity: 0.25 });
    expect(moved.underlays[0]).toEqual({ ...plan.underlays[0], opacity: 0.25, offset: { x: 100, y: -200 } });
    expect(moved.wallFaces).toBe(plan.wallFaces);
  });

  it("refuses an opacity outside 0 to 1 and a Level without an Underlay", async () => {
    const plan = await sample();
    expect(() =>
      applyEdit(plan, { type: "updateUnderlay", levelId: "level-1", changes: { opacity: 1.5 } }),
    ).toThrow(EditError);
    expect(() =>
      applyEdit(plan, { type: "updateUnderlay", levelId: "level-7", changes: { opacity: 0.5 } }),
    ).toThrow(new EditError("level level-7 does not exist"));
    const bare = applyEdit(plan, { type: "removeUnderlay", levelId: "level-1" });
    expect(() =>
      applyEdit(bare, { type: "updateUnderlay", levelId: "level-1", changes: { opacity: 0.5 } }),
    ).toThrow(new EditError("level level-1 has no Underlay"));
  });

  it("removes the Underlay and keeps everything traced on it", async () => {
    const plan = await sample();

    const next = applyEdit(plan, { type: "removeUnderlay", levelId: "level-1" });

    expect(next.underlays).toEqual([]);
    expect(next.wallFaces).toBe(plan.wallFaces);
    expect(next.spaces).toBe(plan.spaces);
  });

  it("sets and clears the check measurement", async () => {
    // The sample has one; clear it first, so clearing returns to a plan without.
    const plan = deepFreeze(
      applyEdit(await sample(), { type: "setCheckMeasurement", levelId: "level-1", measurement: null }),
    );
    const measurement = { pointA: { x: 10, y: 20 }, pointB: { x: 10, y: 120 }, realLengthMm: 2300 };

    const checked = applyEdit(plan, { type: "setCheckMeasurement", levelId: "level-1", measurement });
    const cleared = applyEdit(checked, {
      type: "setCheckMeasurement",
      levelId: "level-1",
      measurement: null,
    });

    expect(checked.underlays[0]!.checkMeasurement).toEqual(measurement);
    expect(cleared.underlays[0]).toEqual(plan.underlays[0]);
    expect("checkMeasurement" in cleared.underlays[0]!).toBe(false);
  });

  it("refuses a check measurement on a single spot", async () => {
    const plan = await sample();
    const spot = { x: 5, y: 5 };
    expect(() =>
      applyEdit(plan, {
        type: "setCheckMeasurement",
        levelId: "level-1",
        measurement: { pointA: spot, pointB: spot, realLengthMm: 1000 },
      }),
    ).toThrow(new EditError("check measurement points A and B are at the same spot"));
  });
});

describe("Alignment point", () => {
  const cal = { pointA: { x: 0, y: 0 }, pointB: { x: 100, y: 0 }, realLengthMm: 1000 }; // 10 mm per pixel
  const withUpper = async () => {
    const base = await sample();
    const upper = applyEdit(base, {
      type: "addLevel",
      level: { name: "Upper", elevationMm: 3000, ceilingHeightMm: 2500 },
    });
    const id = upper.levels.find((l) => l.name === "Upper")!.id;
    const plan = applyEdit(upper, {
      type: "setUnderlay",
      underlay: { levelId: id, file: "upper.png", calibration: cal, offset: { x: 0, y: 0 }, opacity: 1 },
    });
    return { plan: deepFreeze(plan), upperId: id };
  };
  const point = (plan: any, levelId: string, px: { x: number; y: number }) => {
    const u = plan.underlays.find((x: any) => x.levelId === levelId);
    const s = mmPerPixel(u.calibration);
    return { x: u.offset.x + px.x * s, y: u.offset.y + px.y * s };
  };

  it("sets and clears a Level's Alignment point", async () => {
    const plan = await sample();
    const set = applyEdit(plan, { type: "setAlignmentPoint", levelId: "level-1", point: { x: 40, y: 50 } });
    expect(set.underlays[0]!.alignmentPoint).toEqual({ x: 40, y: 50 });
    const cleared = applyEdit(set, { type: "setAlignmentPoint", levelId: "level-1", point: null });
    expect(cleared.underlays[0]).toEqual(plan.underlays[0]);
    expect("alignmentPoint" in cleared.underlays[0]!).toBe(false);
    expect(() =>
      applyEdit(plan, { type: "setAlignmentPoint", levelId: "level-7", point: { x: 1, y: 1 } }),
    ).toThrow(EditError);
  });

  it("aligns by moving only the offset, so both points land on the same plan point", async () => {
    const { plan, upperId } = await withUpper();
    const g = applyEdit(plan, { type: "setAlignmentPoint", levelId: "level-1", point: { x: 300, y: 200 } });
    const both = applyEdit(g, { type: "setAlignmentPoint", levelId: upperId, point: { x: 10, y: 20 } });
    const aligned = applyEdit(both, { type: "alignUnderlay", levelId: upperId });
    const a = point(aligned, "level-1", { x: 300, y: 200 });
    const b = point(aligned, upperId, { x: 10, y: 20 });
    expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
    const { underlays: _u1, ...restBefore } = both;
    const { underlays: _u2, ...restAfter } = aligned;
    expect(restAfter).toEqual(restBefore);
    expect(aligned.underlays.find((u) => u.levelId === "level-1")).toEqual(
      both.underlays.find((u) => u.levelId === "level-1"),
    );
    const upper = aligned.underlays.find((u) => u.levelId === upperId)!;
    expect({ ...upper, offset: 0 }).toEqual({
      ...both.underlays.find((u) => u.levelId === upperId)!,
      offset: 0,
    });
  });

  it("refuses to align without a point on either Underlay, and the ground Level's own", async () => {
    const { plan, upperId } = await withUpper();
    const align = (p: typeof plan, levelId: string) => () => applyEdit(p, { type: "alignUnderlay", levelId });
    expect(align(plan, upperId)).toThrow(/no Alignment point/);
    const withUpperPoint = applyEdit(plan, {
      type: "setAlignmentPoint",
      levelId: upperId,
      point: { x: 1, y: 1 },
    });
    expect(align(withUpperPoint, upperId)).toThrow(/ground Level.*no Alignment point/);
    const g = applyEdit(withUpperPoint, {
      type: "setAlignmentPoint",
      levelId: "level-1",
      point: { x: 1, y: 1 },
    });
    expect(align(g, "level-1")).toThrow(/ground Level/);
    expect(align(applyEdit(g, { type: "removeUnderlay", levelId: upperId }), upperId)).toThrow(/no Underlay/);
  });

  it("reports the same reason the edit refuses with, as a typed value", async () => {
    const { plan, upperId } = await withUpper();
    expect(alignUnderlayBlocker(plan, "level-1")).toBe("ground");
    expect(alignUnderlayBlocker(plan, upperId)).toBe("own");
    const own = applyEdit(plan, { type: "setAlignmentPoint", levelId: upperId, point: { x: 1, y: 1 } });
    expect(alignUnderlayBlocker(own, upperId)).toBe("reference");
    const both = applyEdit(own, { type: "setAlignmentPoint", levelId: "level-1", point: { x: 1, y: 1 } });
    expect(alignUnderlayBlocker(both, upperId)).toBeNull();
    expect(alignUnderlayBlocker(applyEdit(both, { type: "removeUnderlay", levelId: upperId }), upperId)).toBe(
      "no-underlay",
    );
  });
});

describe("Project image files", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

  it("stores an image in the project folder and reads it back", async () => {
    const folder = createMemoryFolder();
    const project = await createProject(folder, { name: "House" });

    await project.storeImage({ name: "ground.png", bytes: png });

    expect(await project.readImage("ground.png")).toEqual(png);
    expect(await folder.read("ground.png")).toEqual(png);
    expect(await project.readImage("missing.png")).toBeUndefined();
  });

  it("refuses an image name outside the project folder, and plan.json", async () => {
    const project = await createProject(createMemoryFolder(), { name: "House" });

    await expect(project.storeImage({ name: "../x.png", bytes: png })).rejects.toThrow(EditError);
    await expect(project.storeImage({ name: "plan.json", bytes: png })).rejects.toThrow(EditError);
    await expect(project.storeImage({ name: "snapshots/a.png", bytes: png })).rejects.toThrow(EditError);
  });
});
