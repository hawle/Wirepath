import type { StoreApi } from "zustand";
import { layoutStore } from "../workbench/layoutStore.ts";
import { view3dStore } from "../view3d/view3dStore.ts";
import type { Session } from "../session/store.ts";
import { BOARD_NOTE_RULES } from "./registry.ts";
import type { WarningEntry } from "./types.ts";

/**
 * A click on a Warning row (the Warnings list, a Circuit card's "Show on plan"): go to the screen
 * that shows it (the Plan tab, or the Circuits page for a Circuit Warning, see `WarningUi.screen`),
 * to the Warning's Level and mode, then either run the rule's own action (arm a tool, open
 * Calibrate) or select its objects with the Select tool and pan to them.
 */
export function activateWarning(entry: WarningEntry, store: StoreApi<Session>): void {
  const at = () => store.getState();
  if (entry.ui?.screen === "circuits") {
    // A Meter's or RCD's Warning is a board note on the page, even when it names Circuits too.
    const circuit = BOARD_NOTE_RULES.has(entry.warning.ruleId)
      ? undefined
      : (at().plan?.circuits ?? []).find((c) => entry.warning.objectIds.includes(c.id));
    if (circuit !== undefined) layoutStore.getState().showCircuit(circuit.id);
    else layoutStore.getState().setTab("circuits");
    return;
  }
  layoutStore.getState().setTab("plan");
  if (entry.levelId !== null && entry.levelId !== at().activeLevelId) at().setActiveLevel(entry.levelId);
  at().setMode(entry.mode);

  if (entry.action !== undefined) {
    entry.action(entry, at());
    return;
  }
  at().setTool("select");
  at().select(entry.selection);
  if (entry.at !== null) at().reveal(entry.at);
  // With 3D on, frame the objects there (the selection has already widened Show Levels up to …).
  if (entry.selection.length > 0 && view3dStore.getState().show3d) view3dStore.getState().frame();
}
