import type { Plan, RoutingResult, RoutingSummary } from "@wirepath/engine";
import { createStore, useStore } from "zustand";
import type { RoutePick } from "./routePick.ts";

/**
 * Routing in the app, session only: the Routes toggle and the last routing result. The Routes
 * themselves are saved in the Plan; the result adds what is derived from them and never saved
 * (Drill points, Crossings, the routing Warnings, the summary).
 */
export interface RoutingState {
  /** The Routes layer is shown in 2D (and 3D, #185). On when the app starts; kept for the session. */
  readonly routesOn: boolean;
  /** The last routing result, and the Plan it belongs to (the Plan its Routes were saved into). */
  readonly result: RoutingResult | null;
  readonly resultPlan: Plan | null;
  /** A run is under way in the Worker. */
  readonly running: boolean;
  /**
   * Circuit legend (#185), read by the 2D Routes layer and by the 3D routes (#184): ids of the
   * Circuits whose cables are hidden in both views. Use `circuitShown`.
   */
  readonly hiddenCircuits: readonly string[];
  /** The Circuit under the pointer in the legend: its cables light up (the others dim) in 2D and 3D. */
  readonly hoverCircuit: string | null;
  /**
   * The cables the run under way re-routes (all of them for a full route): their old routes stay
   * drawn, dimmed, until the result arrives (#188). Empty when no run is under way.
   */
  readonly affected: readonly string[];
  /** The summary of the result before the last one this session (the Route summary's changes); null after a project opens. */
  readonly previousSummary: RoutingSummary | null;
  /** Re-optimize (#189): a full route is under way for the button's spinner. */
  readonly optimizing: boolean;
  /** The cheaper full route Re-optimize found, drawn over the current routes until accepted or discarded. */
  readonly proposal: Proposal | null;
  /** Re-optimize ran and found nothing cheaper ("No better routes found." in the status bar). */
  readonly noBetter: boolean;
  /** Run Re-optimize, accept or discard its proposal. Installed by `connectRouting`; no-ops until then. */
  reoptimize(): void;
  acceptProposal(): void;
  discardProposal(): void;
  /**
   * What the Select tool picked on the Routes layer in 2D or 3D (#186): a run, a Drill point, a
   * Crossing or a Room junction box. The Inspector lists its cables, and the cables not picked
   * fade. A pick and a selection never stand together: picking clears the selection, and a
   * selection (or arming another tool, or Routes off) ends the pick.
   */
  readonly picked: RoutePick | null;
  /** The cable isolated from the picked one's rows (a row click): only it stays lit. */
  readonly isolatedCable: string | null;
  /** The cable whose Inspector row is under the pointer: it lights up. */
  readonly hoverCable: string | null;
  setRoutesOn(on: boolean): void;
  /** Picks a run, Drill point, Crossing or box (a new pick isolates no cable). */
  pick(pick: RoutePick): void;
  /** Ends the pick (and its isolated and hovered cable). */
  clearPick(): void;
  /** Isolates the cable, or shows all the pick's cables again when it is the isolated one. */
  toggleIsolatedCable(cableId: string): void;
  setHoverCable(cableId: string | null): void;
  /** Hides the Circuit, or shows it again. */
  toggleCircuit(circuitId: string): void;
  /** Shows only this Circuit; `allIds` is every Circuit id. */
  showOnlyCircuit(circuitId: string, allIds: readonly string[]): void;
  /** Hides every Circuit in `allIds`, or shows all (`[]`). */
  setHiddenCircuits(ids: readonly string[]): void;
  setHoverCircuit(circuitId: string | null): void;
  /** Back to every Circuit shown, nothing lit (a project opens). */
  resetLegend(): void;
}

/** A Re-optimize result cheaper than the current routes, for the Plan it was worked out for. */
export interface Proposal {
  readonly result: RoutingResult;
  readonly plan: Plan;
  /** The Plan with every Circuit group split again, when that changed its Cables; the routes are its. */
  readonly split: Plan | null;
}

/** Whether a Circuit's cables are drawn (not hidden in the legend). */
export const circuitShown = (s: Pick<RoutingState, "hiddenCircuits">, circuitId: string): boolean =>
  !s.hiddenCircuits.includes(circuitId);

export function createRoutingStore() {
  return createStore<RoutingState>()((set) => ({
    routesOn: true,
    result: null,
    resultPlan: null,
    running: false,
    hiddenCircuits: [],
    hoverCircuit: null,
    affected: [],
    previousSummary: null,
    optimizing: false,
    proposal: null,
    noBetter: false,
    reoptimize: () => {},
    acceptProposal: () => {},
    discardProposal: () => set({ proposal: null }),
    picked: null,
    isolatedCable: null,
    hoverCable: null,
    setRoutesOn: (routesOn) =>
      set(routesOn ? { routesOn } : { routesOn, picked: null, isolatedCable: null, hoverCable: null }),
    pick: (picked) => set({ picked, isolatedCable: null, hoverCable: null }),
    clearPick: () => set({ picked: null, isolatedCable: null, hoverCable: null }),
    toggleIsolatedCable: (id) => set((s) => ({ isolatedCable: s.isolatedCable === id ? null : id })),
    setHoverCable: (hoverCable) => set({ hoverCable }),
    toggleCircuit: (id) =>
      set((s) => ({
        hiddenCircuits: s.hiddenCircuits.includes(id)
          ? s.hiddenCircuits.filter((h) => h !== id)
          : [...s.hiddenCircuits, id],
      })),
    showOnlyCircuit: (id, allIds) => set({ hiddenCircuits: allIds.filter((x) => x !== id) }),
    setHiddenCircuits: (hiddenCircuits) => set({ hiddenCircuits }),
    setHoverCircuit: (hoverCircuit) => set({ hoverCircuit }),
    resetLegend: () => set({ hiddenCircuits: [], hoverCircuit: null }),
  }));
}

export type RoutingStore = ReturnType<typeof createRoutingStore>;

/** The running app's routing state. */
export const routingStore = createRoutingStore();

export const useRouting = <T>(select: (s: RoutingState) => T): T => useStore(routingStore, select);

/**
 * Resolves once no routing run is under way (or after `timeoutMs`), so a save that must hold the
 * latest edit's Routes (closing a folder project) waits for them instead of racing them.
 */
export function whenRouted(store: RoutingStore = routingStore, timeoutMs = 5000): Promise<void> {
  if (!store.getState().running) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    const unsubscribe = store.subscribe((s) => {
      if (!s.running) done();
    });
  });
}
