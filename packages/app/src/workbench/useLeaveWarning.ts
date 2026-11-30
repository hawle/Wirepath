import { useEffect } from "react";
import { isDirty, sessionStore } from "../session/store.ts";

/**
 * A zip project lives in the tab: closing or reloading it with changes not yet downloaded asks the
 * browser to confirm. (The browser shows its own text; pages can't set it.)
 */
export function useLeaveWarning() {
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const state = sessionStore.getState();
      if (state.storage?.kind !== "zip" || !isDirty(state)) return;
      e.preventDefault();
      // Older browsers need a return value to show the prompt.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
}
