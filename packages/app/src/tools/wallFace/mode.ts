import { createStore, useStore } from "zustand";

/** How the Wall face tool draws: a wall pair (a face, then its partner) or single faces. */
export type WallFaceMode = "pair" | "single";

interface WallFaceOptions {
  readonly mode: WallFaceMode;
  /** The thickness preset last chosen on the options bar, in cm. */
  readonly preset: number | null;
  setMode(mode: WallFaceMode): void;
  setPreset(preset: number | null): void;
}

/** The tool's options. Wall pair is the default, and the mode is kept when the tool is disarmed. */
export const wallFaceOptions = createStore<WallFaceOptions>()((set) => ({
  mode: "pair",
  preset: null,
  setMode: (mode) => set({ mode }),
  setPreset: (preset) => set({ preset }),
}));

export const useWallFaceOptions = <T>(selector: (state: WallFaceOptions) => T): T =>
  useStore(wallFaceOptions, selector);
