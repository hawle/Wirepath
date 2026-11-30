import type { Plan } from "@wirepath/engine";
import type { StoreApi } from "zustand";
import type { Session } from "./store.ts";

/** How long after the last finished gesture a folder project is written. */
export const AUTOSAVE_DELAY_MS = 1000;

/**
 * Folder mode autosave: about a second after each finished gesture, save the project. It waits
 * while a gesture is open (a drag's previews are never written), while a save is running, and
 * while a failed save or a change on disk is waiting for the user. Zip projects never autosave.
 * Returns a function that stops it.
 */
export function startAutosave(store: StoreApi<Session>, delayMs = AUTOSAVE_DELAY_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The Plan the timer will save. A newer Plan restarts the wait. */
  let waitingFor: Plan | null = null;

  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    waitingFor = null;
  };

  const sync = (s: Session) => {
    const h = s.history;
    const wanted =
      s.storage?.kind === "folder" &&
      h !== null &&
      h.gestureBase === null &&
      h.present !== s.savedPlan &&
      !s.saving &&
      !s.diskChanged &&
      s.saveError === null;
    if (!wanted) return cancel();
    if (waitingFor === h.present) return;
    cancel();
    waitingFor = h.present;
    timer = setTimeout(() => {
      timer = undefined;
      waitingFor = null;
      void store.getState().saveProject();
    }, delayMs);
  };

  const unsubscribe = store.subscribe(sync);
  sync(store.getState());
  return () => {
    unsubscribe();
    cancel();
  };
}
