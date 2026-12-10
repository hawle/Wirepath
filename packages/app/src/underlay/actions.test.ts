import { createMemoryFolder, createProject, derive, withTopology } from "@wirepath/engine";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../session/store.ts";
import { openMilestone1Sample } from "../test/milestone1Sample.ts";
import { applyCalibration, applyCheck, loadImage, removeCheck, removeImage } from "./actions.ts";
import { underlayStore } from "./underlayStore.ts";

vi.mock("./imageFile.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./imageFile.ts")>()),
  describeImage: async () => ({ url: "blob:test", width: 800, height: 600 }),
}));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const file = (name: string, bytes: Uint8Array) => ({ name, arrayBuffer: async () => bytes.slice().buffer });

const session = () => sessionStore.getState();
const underlays = () => session().plan!.underlays;

async function openEmpty() {
  const project = await createProject(createMemoryFolder(), { name: "House" });
  project.addLevel({ name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 });
  session().closeProject();
  session().openProject(project);
  return project;
}
/** The Milestone 1 sample, proposed once so the RCD groups this old file lacks are not new on the edit under test. */
async function openSample() {
  const project = await openMilestone1Sample();
  project.setPlan(withTopology(project.plan));
  session().closeProject();
  session().openProject(project);
  return project;
}

beforeEach(() => {
  session().closeProject();
  underlayStore.getState().setPending(null);
});

describe("loading and calibrating an image", () => {
  it("shows a loaded image uncalibrated and arms Calibrate; nothing is stored yet", async () => {
    const project = await openEmpty();

    expect(await loadImage(file("ground.png", PNG))).toBeNull();

    expect(underlayStore.getState().pending).toMatchObject({ levelId: "level-1", name: "ground.png" });
    expect(session().tool).toBe("calibrate");
    expect(underlays()).toEqual([]);
    expect(await project.readImage("ground.png")).toBeUndefined();
  });

  it("refuses a file that is not a PNG, JPEG or WebP", async () => {
    await openEmpty();
    const error = await loadImage(file("notes.png", new Uint8Array([1, 2, 3, 4, 5])));
    expect(error).toBe("That file is not a PNG, JPEG or WebP image.");
    expect(underlayStore.getState().pending).toBeNull();
  });

  it("the first Calibration stores the file, puts point A on the plan origin, and is one undo step", async () => {
    const project = await openEmpty();
    await loadImage(file("ground.png", PNG));
    // 100 px along a wall that is 2.5 m long, starting at pixel (200, 120).
    underlayStore.getState().setDraft("calibration", { a: { x: 200, y: 120 }, b: { x: 300, y: 120 } });

    expect(await applyCalibration(2500, false)).toBeNull();

    expect(underlays()).toEqual([
      {
        levelId: "level-1",
        file: "ground.png",
        calibration: { pointA: { x: 200, y: 120 }, pointB: { x: 300, y: 120 }, realLengthMm: 2500 },
        // 25 mm per pixel: pixel (200, 120) is at (0, 0), so the image's corner is at (-5000, -3000).
        offset: { x: -5000, y: -3000 },
        opacity: 0.5,
      },
    ]);
    expect(await project.readImage("ground.png")).toEqual(PNG);
    expect(underlayStore.getState().pending).toBeNull();

    session().undo();
    expect(underlays()).toEqual([]);
    session().redo();
    expect(underlays()).toHaveLength(1);
  });

  it("stores a second image with the same name under another name, so an undo still finds the first", async () => {
    const project = await openEmpty();
    await project.storeImage({ name: "plan.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9]) });
    await loadImage(file("plan.png", PNG));
    underlayStore.getState().setDraft("calibration", { a: { x: 0, y: 0 }, b: { x: 100, y: 0 } });

    await applyCalibration(1000, false);

    expect(underlays()[0]!.file).toBe("plan-2.png");
  });
});

describe("recalibrating", () => {
  const halfEdge = { a: { x: 148, y: 165 }, b: { x: 778, y: 165 } };

  it("scales the plan with the image, as one undo step", async () => {
    await openSample();
    const before = session().plan!;
    underlayStore.getState().setDraft("calibration", halfEdge);

    expect(await applyCalibration(7350, true)).toBeNull();

    const face = (plan: typeof before) => plan.wallFaces.find((f) => f.id === "wall-face-1")!;
    expect(face(session().plan!).b.x).toBe(Math.round(face(before).b.x / 2));
    expect(underlayStore.getState().draft.calibration).toBeNull();
    session().undo();
    expect(session().plan).toBe(before);
  });

  it("keeps the plan and moves only the image", async () => {
    await openSample();
    const before = session().plan!;
    underlayStore.getState().setDraft("calibration", halfEdge);

    await applyCalibration(7350, false);

    expect(session().plan!.wallFaces).toBe(before.wallFaces);
    expect(underlays()[0]!.calibration.realLengthMm).toBe(7350);
  });
});

describe("replace, remove and the check measurement", () => {
  it("replaces the image of a Level that has one, keeping its calibration and arming Calibrate", async () => {
    const project = await openSample();
    const before = underlays()[0]!;

    expect(await loadImage(file("better.png", PNG))).toBeNull();

    expect(underlays()[0]).toEqual({ ...before, file: "better.png" });
    expect(await project.readImage("better.png")).toEqual(PNG);
    expect(underlayStore.getState().pending).toBeNull();
    expect(session().tool).toBe("calibrate");
    session().undo();
    expect(underlays()[0]).toEqual(before);
  });

  it("removes the image and keeps what was traced; undo brings it back", async () => {
    await openSample();
    const before = session().plan!;

    expect(removeImage()).toBeNull();

    expect(underlays()).toEqual([]);
    expect(session().plan!.wallFaces).toBe(before.wallFaces);
    session().undo();
    expect(session().plan).toBe(before);
  });

  it("sets the check measurement and raises the Warning beyond 2%; removing it clears the Warning", async () => {
    await openSample();
    // 100 px read as 2333 mm.
    underlayStore.getState().setDraft("check", { a: { x: 50, y: 20 }, b: { x: 50, y: 120 } });

    expect(applyCheck(2200)).toBeNull();

    expect(underlayStore.getState().draft.check).toBeNull();
    expect(derive(session().plan!).warnings.map((w) => w.ruleId)).toContain("check-measurement-off");

    underlayStore.getState().setDraft("check", { a: { x: 50, y: 20 }, b: { x: 50, y: 120 } });
    expect(applyCheck(2300)).toBeNull();
    expect(derive(session().plan!).warnings.map((w) => w.ruleId)).not.toContain("check-measurement-off");

    expect(removeCheck()).toBeNull();
    expect(underlays()[0]!.checkMeasurement).toBeUndefined();
  });
});
