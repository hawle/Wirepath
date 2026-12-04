import { createStore, useStore } from "zustand";

/**
 * The layout around the plan: the main tab, the Inspector and bottom drawers, and Isolate. Session only, never
 * saved in the project; opening a project starts from `INITIAL` again. The panes (Plan | Both |
 * 3D), the camera, Roof and Show Levels up to … are in `view3dStore`.
 */

export type MainTab = "plan" | "circuits" | "diagram";

/**
 * What Isolate shows. A room for now; the Supply path ticket adds
 * `{ kind: "supply-path"; deviceId }` here.
 */
export type IsolateTarget = { readonly kind: "room"; readonly spaceId: string };

export interface LayoutState {
  readonly tab: MainTab;
  readonly inspectorOpen: boolean;
  /** The bottom drawer is pulled open (to the Circuit legend); closed, it peeks. */
  readonly drawerOpen: boolean;
  readonly isolate: IsolateTarget | null;
  setTab(tab: MainTab): void;
  setInspectorOpen(open: boolean): void;
  setDrawerOpen(open: boolean): void;
  setIsolate(target: IsolateTarget | null): void;
}

// A project opens with the Inspector closed (the plan gets the full width). A selection, an armed
// drawing tool or the top bar Inspector button (the idle sections: Level, Underlay, Roof) open it.
const INITIAL = { tab: "plan", inspectorOpen: false, drawerOpen: false, isolate: null } as const;

export const layoutStore = createStore<LayoutState>()((set) => ({
  ...INITIAL,
  setTab: (tab) => set({ tab }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setIsolate: (isolate) => set({ isolate }),
}));

export const useLayout = <T>(select: (s: LayoutState) => T): T => useStore(layoutStore, select);

/** Back to how a project opens. */
export function resetLayout(): void {
  layoutStore.setState(INITIAL);
}
