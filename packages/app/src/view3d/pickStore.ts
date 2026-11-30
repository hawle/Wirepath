import { createStore, useStore } from "zustand";
import type { Pick } from "./scene/picking.ts";

/** The right-click menu and what it hovers. Session only. */
export interface PickState {
  /** The open menu: where (client pixels) and everything under the cursor, in rank order. */
  readonly menu: { readonly x: number; readonly y: number; readonly picks: readonly Pick[] } | null;
  /** The menu row under the pointer: highlighted in the scene. */
  readonly hover: Pick | null;
  open(menu: NonNullable<PickState["menu"]>): void;
  close(): void;
  setHover(pick: Pick | null): void;
}

export const pickStore = createStore<PickState>()((set) => ({
  menu: null,
  hover: null,
  open: (menu) => set({ menu, hover: null }),
  close: () => set({ menu: null, hover: null }),
  setHover: (hover) => set({ hover }),
}));

export const usePickStore = <T>(select: (s: PickState) => T): T => useStore(pickStore, select);
