import { createStore, useStore } from "zustand";

/**
 * The layout around the plan: the main tab, the Inspector and bottom drawers, and Isolate. Session only, never
 * saved in the project; opening a project starts from `INITIAL` again. The panes (Plan | Both |
 * 3D), the camera, Roof and Show Levels up to … are in `view3dStore`.
 */

export type MainTab = "plan" | "circuits" | "bom";

/** What Isolate shows: one room, or one device's Supply path (#187). */
export type IsolateTarget =
  | { readonly kind: "room"; readonly spaceId: string }
  | { readonly kind: "supply-path"; readonly deviceId: string };

/** What Isolate does for a selected device (the ▴ menu): its Supply path, or its room. */
export type IsolateMode = "supply-path" | "room";

export interface LayoutState {
  readonly tab: MainTab;
  readonly inspectorOpen: boolean;
  /** The Warnings list (right drawer, every tab). It and the Plan tab's Inspector share the right edge, so one closes the other. */
  readonly warningsOpen: boolean;
  /** A Circuit the Circuits page should pick when it shows (a Warnings row names it); the page clears it. */
  readonly circuitPick: string | null;
  /** The bottom drawer is pulled open (to the Circuit legend); closed, it peeks. */
  readonly drawerOpen: boolean;
  readonly isolate: IsolateTarget | null;
  /** What Isolate shows for a selected device; the Supply path unless the ▴ menu says Room. */
  readonly isolateMode: IsolateMode;
  setTab(tab: MainTab): void;
  setInspectorOpen(open: boolean): void;
  setWarningsOpen(open: boolean): void;
  /** Go to the Circuits page with this Circuit picked. */
  showCircuit(circuitId: string): void;
  clearCircuitPick(): void;
  setDrawerOpen(open: boolean): void;
  setIsolate(target: IsolateTarget | null): void;
  setIsolateMode(mode: IsolateMode): void;
}

// A project opens with the Inspector closed (the plan gets the full width). A selection, an armed
// drawing tool or the top bar Inspector button (the idle sections: Level, Underlay, Roof) open it.
const INITIAL = {
  tab: "plan",
  inspectorOpen: false,
  warningsOpen: false,
  circuitPick: null,
  drawerOpen: false,
  isolate: null,
  isolateMode: "supply-path",
} as const;

export const layoutStore = createStore<LayoutState>()((set) => ({
  ...INITIAL,
  setTab: (tab) => set({ tab }),
  setInspectorOpen: (inspectorOpen) =>
    set(inspectorOpen ? { inspectorOpen, warningsOpen: false } : { inspectorOpen }),
  setWarningsOpen: (warningsOpen) =>
    set(warningsOpen ? { warningsOpen, inspectorOpen: false } : { warningsOpen }),
  showCircuit: (circuitPick) => set({ tab: "circuits", circuitPick }),
  clearCircuitPick: () => set({ circuitPick: null }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setIsolate: (isolate) => set({ isolate }),
  setIsolateMode: (isolateMode) => set({ isolateMode }),
}));

export const useLayout = <T>(select: (s: LayoutState) => T): T => useStore(layoutStore, select);

/** Back to how a project opens. */
export function resetLayout(): void {
  layoutStore.setState(INITIAL);
}
