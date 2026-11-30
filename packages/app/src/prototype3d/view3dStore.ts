// PROTOTYPE (throwaway): 3D view state. Session-only, never saved in the project.
import { createStore, useStore } from "zustand";

export type Preset = "oblique" | "top" | "front";

export interface View3d {
  /** "2d" or "3d": which view the stage shows (variant A), or which one is large (variant C). */
  readonly view: "2d" | "3d";
  /** Show Levels up to this Level ID; null = All. */
  readonly upTo: string | null;
  readonly roof: boolean;
  /** Bumped to ask the scene to move the camera. */
  readonly presetRequest: { preset: Preset; n: number } | null;
  readonly frameRequest: number;
  setView(view: "2d" | "3d"): void;
  setUpTo(id: string | null): void;
  setRoof(on: boolean): void;
  preset(preset: Preset): void;
  frame(): void;
}

export const view3dStore = createStore<View3d>()((set, get) => ({
  view: "2d",
  upTo: null,
  roof: true,
  presetRequest: null,
  frameRequest: 0,
  setView: (view) => set({ view }),
  setUpTo: (upTo) => set({ upTo }),
  setRoof: (roof) => set({ roof }),
  preset: (preset) => set({ presetRequest: { preset, n: (get().presetRequest?.n ?? 0) + 1 } }),
  frame: () => set({ frameRequest: get().frameRequest + 1 }),
}));

export const useView3d = <T,>(sel: (s: View3d) => T): T => useStore(view3dStore, sel);

/** Camera kept while the app is open (2D <-> 3D keeps it), not saved. */
export const cameraMemory: { json: string | null } = { json: null };

export function variantParam(): string {
  return new URLSearchParams(location.search).get("variant") ?? "A";
}
