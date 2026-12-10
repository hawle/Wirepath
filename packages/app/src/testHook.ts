import { applyEdit, type Edit, type Plan, type RoutingResult } from "@wirepath/engine";
import type { SelectionItem } from "./session/selection.ts";
import { routingStore } from "./routing/routingStore.ts";
import { sessionStore } from "./session/store.ts";
import { view3dTestApi, type View3dTestApi } from "./view3d/testHandle.ts";

/** What `routing()` reads back: plain data from the routing store. */
export interface RoutingTestState {
  readonly running: boolean;
  /** The last result on screen (its Warnings and summary). */
  readonly result: RoutingResult | null;
  /** Re-optimize under way, its proposal, or "No better routes found.". */
  readonly optimizing: boolean;
  readonly proposal: RoutingResult | null;
  /** The proposal splits the Circuit groups again (#268): its routes are of other Cables, so it may be longer. */
  readonly resplit: boolean;
  readonly noBetter: boolean;
}

/**
 * What end-to-end tests can reach on `window.__wirepath`. Installed by the dev server only, never
 * in a shipped build (only a build made with VITE_TEST_HOOK=1 has it, for measuring a production
 * build: see playwright.config.ts). A test drives the app through the real UI wherever the UI can do the job; this hook
 * is for the rest (an edit no tool makes yet, or reading the Plan back to check it).
 */
export interface WirepathTestHook {
  /** Apply an engine edit to the Plan on screen as one undo step, as a tool would. */
  edit(edit: Edit): void;
  /**
   * A gesture as a drag makes one: `begin` opens it, each `preview` shows an edit applied to the
   * Plan it opened on (as a drag preview does), `end` commits the last preview as one undo step.
   */
  readonly gesture: { begin(): void; preview(edit: Edit): void; end(): void; cancel(): void };
  /** The Plan on screen, or null on the start screen. */
  plan(): Plan | null;
  /** The selection, shared by 2D and 3D. */
  selection(): readonly SelectionItem[];
  /** Replace the selection, as a click in 2D does (3D follows, and widens Show Levels up to … for a hidden object). */
  select(items: readonly SelectionItem[]): void;
  /** The 3D view while its scene is on screen, else null. */
  view3d(): View3dTestApi | null;
  /**
   * The routing Worker: a run is under way; the last result on screen (its Warnings and summary);
   * Re-optimize under way, its proposal, or "No better routes found.".
   */
  routing(): RoutingTestState;
}

declare global {
  interface Window {
    __wirepath?: WirepathTestHook;
  }
}

export function installTestHook(): void {
  window.__wirepath = {
    edit(edit) {
      const { plan, commitPlan } = sessionStore.getState();
      if (plan !== null) commitPlan(applyEdit(plan, edit));
    },
    gesture: {
      begin: () => sessionStore.getState().beginGesture(),
      preview(edit) {
        const { history, previewPlan } = sessionStore.getState();
        const base = history?.gestureBase ?? history?.present;
        if (base != null) previewPlan(applyEdit(base, edit));
      },
      end: () => sessionStore.getState().endGesture(),
      cancel: () => sessionStore.getState().cancelGesture(),
    },
    plan: () => sessionStore.getState().plan,
    selection: () => sessionStore.getState().selection,
    select: (items) => sessionStore.getState().select(items),
    view3d: view3dTestApi,
    routing: () => {
      const { running, result, optimizing, proposal, noBetter } = routingStore.getState();
      return {
        running,
        result,
        optimizing,
        proposal: proposal?.result ?? null,
        resplit: proposal !== null && proposal.split !== null,
        noBetter,
      };
    },
  };
}
