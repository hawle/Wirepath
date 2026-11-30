import { createStore, useStore } from "zustand";

/** Attic view options. They belong to the view, not the Plan: never saved, never undone. */
export interface AtticView {
  /** The Headroom shading is drawn in Attic mode; on by default. */
  readonly headroomShown: boolean;
  setHeadroomShown(shown: boolean): void;
}

export const atticView = createStore<AtticView>()((set) => ({
  headroomShown: true,
  setHeadroomShown: (headroomShown) => set({ headroomShown }),
}));

export const useAtticView = <T>(selector: (state: AtticView) => T): T => useStore(atticView, selector);
