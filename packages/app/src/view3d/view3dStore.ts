import { createStore, useStore } from "zustand";

/**
 * The 2D / 3D panels and the 3D camera requests. Session only: kept while the app is open, reset
 * when it is reopened, never saved in the project. Later slices add their 3D view settings here
 * (Show Levels up to …, the Roof switch).
 */

export type Panel = "2d" | "3d";
/** PROTOTYPE #162: "oblique" is ISO; sw / se / ne / nw are the AutoCAD-style isometric views. */
export type Preset = "oblique" | "top" | "front" | "sw" | "se" | "ne" | "nw";

/** The 2D panel's share of the stage when both panels are on. */
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;

export interface View3dState {
  readonly show2d: boolean;
  readonly show3d: boolean;
  /** The 2D panel's share of the stage width when both are on. */
  readonly split: number;
  /** Bumped to ask the 3D camera to move to a preset; `n` makes a repeat a new request. */
  readonly presetRequest: { readonly preset: Preset; readonly n: number } | null;
  /** Bumped to ask the 3D camera to frame the selection (or the building). */
  readonly frameRequest: number;
  /** What the last frame request is about: the roof of a Level, or (null) the selection. */
  readonly frameRoof: string | null;
  /** Show Levels up to …: the Level whose floor and everything below it show; null is All. */
  readonly upTo: string | null;
  /** The Roof switch: off hides the roof and leaves the Attic areas. */
  readonly roof: boolean;
  setUpTo(levelId: string | null): void;
  setRoof(on: boolean): void;
  /** Turn a panel on or off. Turning off the last one on switches to the other. */
  toggle(panel: Panel): void;
  show(panel: Panel): void;
  /** Turn this panel on and the other off. */
  showOnly(panel: Panel): void;
  setSplit(split: number): void;
  preset(preset: Preset): void;
  /** Frame the selection (or the building); with a Level's ID, frame that Level's roof. */
  frame(roofOfLevelId?: string): void;
  /** Show a Level's roof: Roof on, Show Levels All, framed. Does nothing when the 3D panel is off. */
  revealRoof(levelId: string): void;
}

const INITIAL = {
  show2d: true,
  show3d: true,
  split: 0.5,
  presetRequest: null,
  frameRequest: 0,
  frameRoof: null,
  upTo: null,
  roof: true,
} as const;

export const view3dStore = createStore<View3dState>()((set, get) => ({
  ...INITIAL,
  toggle(panel) {
    const { show2d, show3d } = get();
    if (panel === "2d") set(show2d && !show3d ? { show2d: false, show3d: true } : { show2d: !show2d });
    else set(show3d && !show2d ? { show3d: false, show2d: true } : { show3d: !show3d });
  },
  show: (panel) => set(panel === "2d" ? { show2d: true } : { show3d: true }),
  showOnly: (panel) => set({ show2d: panel === "2d", show3d: panel === "3d" }),
  setSplit: (split) => set({ split: Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, split)) }),
  preset: (preset) => set({ presetRequest: { preset, n: (get().presetRequest?.n ?? 0) + 1 } }),
  setUpTo: (upTo) => set({ upTo }),
  setRoof: (roof) => set({ roof }),
  frame: (roofOfLevelId) => set({ frameRequest: get().frameRequest + 1, frameRoof: roofOfLevelId ?? null }),
  revealRoof(levelId) {
    if (!get().show3d) return;
    set({ roof: true, upTo: null });
    get().frame(levelId);
  },
}));

export const useView3d = <T>(select: (s: View3dState) => T): T => useStore(view3dStore, select);

/** Back to how the app opens (tests). */
export function resetView3d(): void {
  view3dStore.setState(INITIAL);
}
