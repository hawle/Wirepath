import { createStore, useStore } from "zustand";
import { sessionStore } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import type { ImageInfo, ImageMime } from "./imageFile.ts";

/** An image the user has loaded but not calibrated yet: it is only in memory until the first Calibration. */
export interface PendingImage {
  readonly levelId: string;
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly mime: ImageMime;
  readonly info: ImageInfo;
}

/** Two points on the image, in whole pixels. */
export interface Edge {
  readonly a: Point;
  readonly b: Point;
}

/** Which edge a drag on the canvas draws: the Calibration's or the check measurement's. */
export type CalibrateTarget = "calibration" | "check";

/**
 * Underlay state that is not part of the Plan: the image waiting for its first Calibration, the
 * edges being drawn in the Calibrate tool, and whether the image is unlocked for moving.
 */
export interface UnderlayState {
  readonly pending: PendingImage | null;
  readonly target: CalibrateTarget;
  /** The edges drawn but not yet applied, in image pixels. */
  readonly draft: { readonly calibration: Edge | null; readonly check: Edge | null };
  /** The image can be dragged (Move image). */
  readonly moveImage: boolean;
  /** The pick for the Alignment point is armed: the next click on the image sets it. */
  readonly aligning: boolean;
  setPending(pending: PendingImage | null): void;
  setTarget(target: CalibrateTarget): void;
  setDraft(target: CalibrateTarget, edge: Edge | null): void;
  clearDrafts(): void;
  setMoveImage(on: boolean): void;
  setAligning(on: boolean): void;
}

const noDraft = { calibration: null, check: null } as const;

export function createUnderlayStore() {
  return createStore<UnderlayState>()((set, get) => ({
    pending: null,
    target: "calibration",
    draft: noDraft,
    moveImage: false,
    aligning: false,
    setPending: (pending) => set({ pending, draft: noDraft, target: "calibration" }),
    setTarget: (target) => set({ target }),
    setDraft: (target, edge) => set({ draft: { ...get().draft, [target]: edge } }),
    clearDrafts: () => set({ draft: noDraft }),
    setMoveImage: (moveImage) => set({ moveImage }),
    setAligning: (aligning) => set({ aligning }),
  }));
}

export const underlayStore = createUnderlayStore();

export const useUnderlay = <T>(selector: (state: UnderlayState) => T): T => useStore(underlayStore, selector);

// Everything here belongs to one Level of one open project: leaving either drops it.
let watched: { project: unknown; levelId: string | null } = { project: null, levelId: null };
let watchedTool = sessionStore.getState().tool;
sessionStore.subscribe((session) => {
  // Arming any other tool (Calibrate, a drawing tool) ends an Alignment point pick.
  if (session.tool !== watchedTool) {
    watchedTool = session.tool;
    if (session.tool !== "select") underlayStore.getState().setAligning(false);
  }
  const next = { project: session.project, levelId: session.activeLevelId };
  if (next.project === watched.project && next.levelId === watched.levelId) return;
  watched = next;
  const state = underlayStore.getState();
  state.setPending(null);
  state.setMoveImage(false);
  state.setAligning(false);
});
