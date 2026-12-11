import { useEffect } from "react";
import { startRecovery } from "../session/recovery.ts";
import { sessionStore } from "../session/store.ts";
import { indexedDbRecovery } from "../storage/recovery.ts";

/** A project with unsaved changes keeps a background copy in the browser, for the start screen to offer after a reload. */
export function useRecovery() {
  useEffect(() => startRecovery(sessionStore, indexedDbRecovery), []);
}
