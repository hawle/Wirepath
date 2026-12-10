import { createStore, useStore } from "zustand";

/** The Joints section's view: Totals first, then Per box and Per Circuit. */
export type JointsView = "totals" | "box" | "circuit";

/** Which Joints view shows. Session only; kept while the BOM tab is left and opened again. */
export interface JointsViewState {
  readonly view: JointsView;
  setView(view: JointsView): void;
}

export const jointsViewStore = createStore<JointsViewState>()((set) => ({
  view: "totals",
  setView: (view) => set({ view }),
}));

export const useJointsView = <T>(selector: (s: JointsViewState) => T): T =>
  useStore(jointsViewStore, selector);
