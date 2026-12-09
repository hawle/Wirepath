import { createStore, useStore } from "zustand";

/**
 * The layout around the plan: the main tab, the Inspector and bottom drawers, and Isolate. Session only, never
 * saved in the project; opening a project starts from `INITIAL` again. The panes (Plan | Both |
 * 3D), the camera, Roof and Show Levels up to … are in `view3dStore`.
 */

export type MainTab = "plan" | "circuits" | "diagram" | "bom"; // PROTOTYPE (#234): "bom"

/** What Isolate shows: one room, or one device's Supply path (#187). */
export type IsolateTarget =
  | { readonly kind: "room"; readonly spaceId: string }
  | { readonly kind: "supply-path"; readonly deviceId: string };

/** What Isolate does for a selected device (the ▴ menu): its Supply path, or its room. */
export type IsolateMode = "supply-path" | "room";

export interface LayoutState {
  readonly tab: MainTab;
  readonly inspectorOpen: boolean;
  /** The bottom drawer is pulled open (to the Circuit legend); closed, it peeks. */
  readonly drawerOpen: boolean;
  readonly isolate: IsolateTarget | null;
  /** What Isolate shows for a selected device; the Supply path unless the ▴ menu says Room. */
  readonly isolateMode: IsolateMode;
  setTab(tab: MainTab): void;
  setInspectorOpen(open: boolean): void;
  setDrawerOpen(open: boolean): void;
  setIsolate(target: IsolateTarget | null): void;
  setIsolateMode(mode: IsolateMode): void;
}

// A project opens with the Inspector closed (the plan gets the full width). A selection, an armed
// drawing tool or the top bar Inspector button (the idle sections: Level, Underlay, Roof) open it.
const INITIAL = {
  tab: "plan",
  inspectorOpen: false,
  drawerOpen: false,
  isolate: null,
  isolateMode: "supply-path",
} as const;

export const layoutStore = createStore<LayoutState>()((set) => ({
  ...INITIAL,
  setTab: (tab) => set({ tab }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setIsolate: (isolate) => set({ isolate }),
  setIsolateMode: (isolateMode) => set({ isolateMode }),
}));

export const useLayout = <T>(select: (s: LayoutState) => T): T => useStore(layoutStore, select);

/** Back to how a project opens. */
export function resetLayout(): void {
  layoutStore.setState(INITIAL);
}
