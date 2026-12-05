import type { DrillPoint, Plan } from "@wirepath/engine";
import * as THREE from "three";
import { buildScene, disposeScene, type SceneBuild } from "./buildScene.ts";
import type { Materials } from "./materials.ts";

/** During a gesture the roof is built again at most this often (it is the slowest part). */
export const ROOF_HOLD_MS = 150;

/** The parts held during a gesture: the roof with its attic floor. */
const HELD = new Set(["roof", "attic-floor"]);

export interface Clock {
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realClock: Clock = {
  now: () => performance.now(),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface SceneUpdater {
  /**
   * The group to put in the 3D scene: it always holds the newest build's root and nothing else.
   * Put it in the scene once; call for a new frame from `onBuild`.
   */
  readonly stage: THREE.Group;
  /**
   * Show this Plan (with the last routing result's Drill points): build it from the scene on
   * screen, reusing the parts that did not change.
   */
  update(plan: Plan, gestureOpen: boolean, drillPoints?: readonly DrillPoint[]): void;
  /** Free the scene on screen and stop any pending roof update. */
  dispose(): void;
}

/**
 * Keeps the 3D scene in step with the Plan on screen. Every Plan is built at once, reusing the
 * unchanged parts of the scene before it. During a gesture (a drag's previews) the roof and attic
 * floor are taken over as they were unless 150 ms have passed since they were last built; a held
 * roof is caught up 150 ms after its last build even if no other preview comes, and the gesture's
 * end builds it again.
 */
export function createSceneUpdater(
  materials: Materials,
  /** Called with each new build and how long it took (ms). */
  onBuild: (build: SceneBuild, ms: number) => void,
  clock: Clock = realClock,
): SceneUpdater {
  const stage = new THREE.Group();
  stage.name = "stage";
  let current: SceneBuild | null = null;
  let roofBuiltAt = -Infinity;
  let pending: unknown = null;
  let latest: Plan | null = null;
  let latestDrills: readonly DrillPoint[] = [];

  const cancel = () => {
    if (pending !== null) clock.clearTimeout(pending);
    pending = null;
  };
  const build = (plan: Plan, holdRoof: boolean, drillPoints: readonly DrillPoint[]) => {
    const start = clock.now();
    const before = current;
    current = buildScene(plan, materials, {
      previous: before,
      hold: holdRoof ? HELD : undefined,
      drillPoints,
    });
    // Swap at once: the old root has lost its reused parts and the rest is disposed, so it must
    // never be drawn again (drawing it would upload the disposed geometry again, for good).
    if (before !== null) stage.remove(before.root);
    stage.add(current.root);
    const end = clock.now();
    if (!holdRoof) roofBuiltAt = end;
    onBuild(current, end - start);
  };

  return {
    stage,
    update(plan, gestureOpen, drillPoints = []) {
      latest = plan;
      latestDrills = drillPoints;
      const now = clock.now();
      const hold = gestureOpen && current !== null && now - roofBuiltAt < ROOF_HOLD_MS;
      if (!hold) cancel();
      build(plan, hold, drillPoints);
      if (hold && pending === null)
        pending = clock.setTimeout(
          () => {
            pending = null;
            if (latest !== null) build(latest, false, latestDrills);
          },
          roofBuiltAt + ROOF_HOLD_MS - now,
        );
    },
    dispose() {
      cancel();
      if (current !== null) {
        stage.remove(current.root);
        disposeScene(current);
      }
      current = null;
      latest = null;
    },
  };
}
