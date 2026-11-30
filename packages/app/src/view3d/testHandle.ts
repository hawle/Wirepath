/**
 * What the end-to-end tests can read of the 3D view, through `window.__wirepath.view3d()`. The 3D
 * panel registers it while its scene is on screen. Every method returns plain data, so a test can
 * call it inside `page.evaluate`; `three` gives the live objects for anything else (read only).
 */
export interface View3dTestApi {
  /** Every tagged object in the scene (see `scene/tags.ts`), with its world box in metres. */
  objects(): View3dObject[];
  /** Where the centre of a named object (`wall:<id>`, `opening:<id>`, …) is, in client pixels; null if off screen or absent. */
  screenPoint(name: string): { x: number; y: number } | null;
  /** The camera's position and target in metres, rounded to the millimetre. */
  camera(): { position: [number, number, number]; target: [number, number, number] };
  /** Draw calls of the last frame, the geometries on the GPU and the WebGL renderer's name. */
  renderer(): { calls: number; triangles: number; geometries: number; name: string };
  /** The scene builds since the page opened (the last 1,000): how long each took, parts built and reused. */
  builds(): readonly SceneBuildRecord[];
  /** The live scene, camera, renderer and camera controls. */
  readonly three: {
    readonly scene: unknown;
    readonly camera: unknown;
    readonly gl: unknown;
    readonly controls: unknown;
  };
}

export interface View3dObject {
  readonly name: string;
  readonly kind: string;
  readonly id: string;
  readonly levelId: string | null;
  /** Hidden by itself or by a group above it (Show Levels up to …). */
  readonly visible: boolean;
  readonly min: [number, number, number];
  readonly max: [number, number, number];
}

export interface SceneBuildRecord {
  readonly ms: number;
  readonly built: number;
  readonly reused: number;
  /** Whether the roof part was built again. */
  readonly roof: boolean;
}

const buildLog: SceneBuildRecord[] = [];

/** Note a scene build for `builds()`. */
export function recordSceneBuild(record: SceneBuildRecord): void {
  buildLog.push(record);
  if (buildLog.length > 1000) buildLog.shift();
}

export const sceneBuilds = (): readonly SceneBuildRecord[] => buildLog.slice();

let current: View3dTestApi | null = null;

export function setView3dTestApi(api: View3dTestApi | null): void {
  current = api;
}

export const view3dTestApi = (): View3dTestApi | null => current;
