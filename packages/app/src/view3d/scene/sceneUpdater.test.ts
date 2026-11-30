import { applyEdit, buildingModel, createMemoryFolder, createProject, type Plan } from "@wirepath/engine";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { SceneBuild } from "./buildScene.ts";
import { materialsFor } from "./materials.ts";
import type { Palette } from "./palette.ts";
import { createSceneUpdater, type Clock } from "./sceneUpdater.ts";

type Pt = { x: number; y: number };
const P = (x: number, y: number): Pt => ({ x, y });
const loop = (...pts: Pt[]) => pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length]! }));
const grey = new THREE.Color(0.5, 0.5, 0.5);
const palette = Object.fromEntries(
  [
    "paper",
    "slab",
    "wall",
    "ceiling",
    "glass",
    "room",
    "device",
    "accent",
    "warn",
    "trunk",
    "avoid",
    "keepout",
  ].map((k) => [k, grey]),
) as unknown as Palette;
const materials = materialsFor(palette);

/** A 6 m × 4 m box of 200 mm Walls with its room and a flat roof (faces 1–4 outer, 5–8 inner). */
let plan: Plan;
beforeAll(async () => {
  let p = (await createProject(createMemoryFolder(), { name: "House" })).plan;
  p = applyEdit(p, { type: "addLevel", level: { name: "Ground", elevationMm: 0, ceilingHeightMm: 2700 } });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: loop(P(0, 0), P(6000, 0), P(6000, 4000), P(0, 4000)),
  });
  p = applyEdit(p, {
    type: "addWallFaces",
    levelId: "level-1",
    faces: loop(P(200, 200), P(5800, 200), P(5800, 3800), P(200, 3800)),
  });
  p = applyEdit(p, { type: "addRoom", levelId: "level-1", point: P(3000, 2000), name: "Room" });
  plan = applyEdit(p, { type: "setRoof", levelId: "level-1", changes: { kind: "flat" } });
});

/** A clock the test moves by hand. */
function fakeClock() {
  let time = 0;
  let timers: { at: number; run: () => void; id: number }[] = [];
  let next = 1;
  const clock: Clock = {
    now: () => time,
    setTimeout(run, ms) {
      const id = next++;
      timers.push({ at: time + ms, run, id });
      return id;
    },
    clearTimeout(id) {
      timers = timers.filter((t) => t.id !== id);
    },
  };
  const advance = (ms: number) => {
    const end = time + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (due === undefined) break;
      timers = timers.filter((t) => t !== due);
      time = due.at;
      due.run();
    }
    time = end;
  };
  return { clock, advance, now: () => time };
}

/** Run a drag of the east inner face: one preview every 16 ms for `ms`. */
function setup() {
  const { clock, advance, now } = fakeClock();
  const builds: { at: number; build: SceneBuild }[] = [];
  const updater = createSceneUpdater(materials, (build) => builds.push({ at: now(), build }), clock);
  const roofBuilds = () =>
    builds.filter((b, i) => i === 0 || builds[i - 1]!.build.parts.get("roof") !== b.build.parts.get("roof"));
  return { updater, builds, advance, roofBuilds, now };
}
const preview = (k: number) =>
  applyEdit(plan, { type: "moveFace", faceId: "wall-face-6", distanceMm: 10 + k * 5, preview: true });

describe("the scene updater", () => {
  it("builds the scene for each Plan, outside a gesture with the roof each time", () => {
    const { updater, builds, roofBuilds, advance } = setup();
    updater.update(plan, false);
    for (let k = 0; k < 5; k++) {
      advance(16);
      updater.update(preview(k), false);
    }
    expect(builds).toHaveLength(6);
    expect(roofBuilds()).toHaveLength(6);
  });

  it("during a gesture rebuilds the roof at most once per 150 ms, the rest every preview, and the roof once on end", () => {
    const { updater, builds, roofBuilds, advance, now } = setup();
    updater.update(plan, false);
    advance(1000);
    let last = plan;
    for (let k = 0; now() < 2000; k++) {
      advance(16);
      last = preview(k);
      const before = builds.length;
      updater.update(last, true);
      expect(builds.length).toBeGreaterThan(before);
      // The dragged face's Wall is in the build on screen every preview.
      const shown = builds.at(-1)!.build;
      const band = buildingModel(last).levels[0]!.walls.find((w) => w.wallId.includes("wall-face-6"))!;
      expect(shown.parts.get(`wall:${band.wallId}`)!.key[0]).toBe(band);
    }
    const during = roofBuilds().filter((b) => b.at > 1000);
    expect(during.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < during.length; i++)
      expect(during[i]!.at - during[i - 1]!.at).toBeGreaterThanOrEqual(150);

    advance(5); // the gesture ends before the next roof update is due
    const ended = roofBuilds().length;
    updater.update(last, false);
    expect(roofBuilds().length).toBe(ended + 1);
    expect(builds.at(-1)!.build.parts.get("roof")!.key[0]).toBe(buildingModel(last).roof);
    // Nothing more is due after the end.
    const count = builds.length;
    advance(1000);
    expect(builds.length).toBe(count);
  });

  it("catches the roof up 150 ms after the drag pauses mid-gesture", () => {
    const { updater, builds, advance } = setup();
    updater.update(plan, false);
    advance(1000);
    updater.update(preview(0), true); // roof due: built now
    advance(16);
    const paused = preview(1);
    updater.update(paused, true); // held
    expect(builds.at(-1)!.build.parts.get("roof")!.key[0]).not.toBe(buildingModel(paused).roof);
    advance(200);
    expect(builds.at(-1)!.build.parts.get("roof")!.key[0]).toBe(buildingModel(paused).roof);
  });

  it("puts each build on its stage at once, in place of the one before", () => {
    const { updater, builds, advance } = setup();
    updater.update(plan, false);
    expect(updater.stage.children).toEqual([builds[0]!.build.root]);
    updater.update(preview(0), true);
    updater.update(preview(1), true); // roof held
    advance(200); // the roof catches up
    expect(builds).toHaveLength(4);
    expect(updater.stage.children).toEqual([builds[3]!.build.root]);
  });

  it("disposes the scene on screen when it is disposed", () => {
    const { updater, builds } = setup();
    updater.update(plan, false);
    let disposed = 0;
    builds[0]!.build.root.traverse((o) =>
      (o as THREE.Mesh).geometry?.addEventListener("dispose", () => disposed++),
    );
    updater.dispose();
    expect(disposed).toBeGreaterThan(0);
    expect(updater.stage.children).toEqual([]);
  });
});
