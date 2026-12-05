import type { Plan, RoutingResult } from "@wirepath/engine";
import { createStore, useStore } from "zustand";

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
  setRoutesOn(on: boolean): void;
}

export function createRoutingStore() {
  return createStore<RoutingState>()((set) => ({
    routesOn: true,
    result: null,
    resultPlan: null,
    running: false,
    setRoutesOn: (routesOn) => set({ routesOn }),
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
