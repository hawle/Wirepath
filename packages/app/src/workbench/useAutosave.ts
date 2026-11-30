import { useEffect } from "react";
import { startAutosave } from "../session/autosave.ts";
import { sessionStore } from "../session/store.ts";

/** Folder projects save themselves about a second after each finished gesture. */
export function useAutosave() {
  useEffect(() => startAutosave(sessionStore), []);
}
