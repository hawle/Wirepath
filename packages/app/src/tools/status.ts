import { createStore, useStore } from "zustand";

/**
 * What a tool tells the status bar while it works: the value typed so far and the last refusal.
 * Every tool shares it; a tool clears it when it resets.
 */
export interface ToolStatus {
  readonly typed: string;
  /** Why the last action was refused, until the next one. */
  readonly refusal: string | null;
  setTyped(typed: string): void;
  setRefusal(refusal: string | null): void;
  clear(): void;
}

export const toolStatus = createStore<ToolStatus>()((set) => ({
  typed: "",
  refusal: null,
  setTyped: (typed) => set({ typed }),
  setRefusal: (refusal) => set({ refusal }),
  clear: () => set({ typed: "", refusal: null }),
}));

export const useToolStatus = <T>(selector: (state: ToolStatus) => T): T => useStore(toolStatus, selector);
