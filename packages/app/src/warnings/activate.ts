import type { StoreApi } from "zustand";
import type { Session } from "../session/store.ts";
import type { WarningEntry } from "./types.ts";

/**
 * A click on a Warning row: go to the Warning's Level and mode, then either run the rule's own
 * action (arm a tool, open Calibrate) or select its objects with the Select tool and pan to them.
 */
export function activateWarning(entry: WarningEntry, store: StoreApi<Session>): void {
  const at = () => store.getState();
  if (entry.levelId !== null && entry.levelId !== at().activeLevelId) at().setActiveLevel(entry.levelId);
  at().setMode(entry.mode);

  if (entry.action !== undefined) {
    entry.action(entry, at());
    return;
  }
  at().setTool("select");
  at().select(entry.selection);
  if (entry.at !== null) at().reveal(entry.at);
}
