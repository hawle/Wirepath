import { createStore, useStore } from "zustand";

/**
 * The panes (Plan | Both | 3D) and the 3D camera requests, Show Levels up to … and Roof. Session
 * only: kept while the app is open, reset when it is reopened, never saved in the project.
 */

export type Panel = "2d" | "3d";
/** Plan | Both | 3D in the top bar. */
export type Layout = "plan" | "both" | "3d";
/** The isometric views on ISO ▾, named by the corner the camera looks from (plan north up). */
export type IsoCorner = "sw" | "se" | "ne" | "nw";
export const ISO_CORNERS: readonly IsoCorner[] = ["sw", "se", "ne", "nw"];
export type Preset = IsoCorner | "top" | "front";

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
  /** The Roof switch: off hides the roof and leaves the Attic areas. Off when the app opens. */
  readonly roof: boolean;
  /** The Attic areas switch: off hides the Trunk, Avoid and Keep-out areas in 2D and 3D (routing is unchanged). On when the app opens. */
  readonly atticAreas: boolean;
  /** The isometric view ISO ▾ repeats: the last one chosen. */
  readonly iso: IsoCorner;
  setUpTo(levelId: string | null): void;
  setRoof(on: boolean): void;
  setAtticAreas(on: boolean): void;
  setLayout(layout: Layout): void;
  show(panel: Panel): void;
  /** Turn this panel on and the other off. */
  showOnly(panel: Panel): void;
  setSplit(split: number): void;
  preset(preset: Preset): void;
  /** Move to an isometric view and make it the one ISO ▾ repeats. */
  isoView(corner: IsoCorner): void;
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
  // The plan opens with the roof off, so the attic (and, later, its cables) shows.
  roof: false,
  atticAreas: true,
  iso: "se",
} as const;

export const view3dStore = createStore<View3dState>()((set, get) => ({
  ...INITIAL,
  setLayout: (layout) => set({ show2d: layout !== "3d", show3d: layout !== "plan" }),
  show: (panel) => set(panel === "2d" ? { show2d: true } : { show3d: true }),
  showOnly: (panel) => set({ show2d: panel === "2d", show3d: panel === "3d" }),
  setSplit: (split) => set({ split: Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, split)) }),
  preset: (preset) => set({ presetRequest: { preset, n: (get().presetRequest?.n ?? 0) + 1 } }),
  isoView(corner) {
    set({ iso: corner });
    get().preset(corner);
  },
  setUpTo: (upTo) => set({ upTo }),
  setRoof: (roof) => set({ roof }),
  setAtticAreas: (atticAreas) => set({ atticAreas }),
  frame: (roofOfLevelId) => set({ frameRequest: get().frameRequest + 1, frameRoof: roofOfLevelId ?? null }),
  revealRoof(levelId) {
    if (!get().show3d) return;
    set({ roof: true, upTo: null });
    get().frame(levelId);
  },
}));

/** Which of Plan | Both | 3D the panes show. */
export const layoutOf = (s: Pick<View3dState, "show2d" | "show3d">): Layout =>
  s.show2d && s.show3d ? "both" : s.show3d ? "3d" : "plan";

export const useView3d = <T>(select: (s: View3dState) => T): T => useStore(view3dStore, select);

/** Back to how the app opens (tests). */
export function resetView3d(): void {
  view3dStore.setState(INITIAL);
}
