import { useEffect } from "react";
import { isDirty, sessionStore } from "../session/store.ts";

/**
 * Closing or reloading with changes not yet saved asks the browser to confirm: a zip project not yet
 * downloaded, or a folder project whose autosave is still waiting or has failed. (The browser shows its own text; pages can't set it.)
 */
export function useLeaveWarning() {
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const state = sessionStore.getState();
      if (state.storage === null || !isDirty(state)) return;
      e.preventDefault();
      // Older browsers need a return value to show the prompt.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
}
