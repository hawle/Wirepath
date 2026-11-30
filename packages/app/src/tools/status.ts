import { createStore, useStore } from "zustand";

/**
 * What a tool tells the status bar while it works: the value typed so far, the last refusal and
 * the snap the cursor is on. Every tool shares it; a tool clears it when it resets.
 */
export interface ToolStatus {
  readonly typed: string;
  /** Why the last action was refused, until the next one. */
  readonly refusal: string | null;
  /** The name of the snap the cursor is on (or "Snapping off"); null when the point is free. */
  readonly snap: string | null;
  setTyped(typed: string): void;
  setRefusal(refusal: string | null): void;
  setSnap(snap: string | null): void;
  clear(): void;
}

export const toolStatus = createStore<ToolStatus>()((set) => ({
  typed: "",
  refusal: null,
  snap: null,
  setTyped: (typed) => set({ typed }),
  setRefusal: (refusal) => set({ refusal }),
  setSnap: (snap) => set({ snap }),
  clear: () => set({ typed: "", refusal: null, snap: null }),
}));

export const useToolStatus = <T>(selector: (state: ToolStatus) => T): T => useStore(toolStatus, selector);
