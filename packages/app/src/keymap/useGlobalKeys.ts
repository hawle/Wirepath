import { useEffect } from "react";
import { clearCorner } from "../attic/cornerSelection.ts";
import { stopLinkPick } from "../devices/linkPick.ts";
import { removeWaypoints } from "../routing/pinDrag.ts";
import { routingStore } from "../routing/routingStore.ts";
import { deleteEditFor } from "../session/deleteSelection.ts";
import { sessionStore, type Session } from "../session/store.ts";
import { CANVAS_TOOLS } from "../tools/registry.ts";
import { ZOOM_STEP } from "../view/matrix.ts";
import { matchBinding, type Binding } from "./registry.ts";

/**
 * What each key action does. A binding in the registry without an entry here does nothing yet;
 * the ticket that builds the behaviour adds the handler.
 */
const HANDLERS: Record<string, (s: Session) => void> = {
  "history.undo": (s) => s.undo(),
  "history.redo": (s) => s.redo(),
  "level.up": (s) => s.stepLevel(1),
  "level.down": (s) => s.stepLevel(-1),
  "view.fit": (s) => s.fit(),
  "view.zoomIn": (s) => s.zoomBy(ZOOM_STEP),
  "view.zoomOut": (s) => s.zoomBy(1 / ZOOM_STEP),
  "project.download": (s) => void s.saveProject(),
  "help.shortcuts": (s) => s.setShortcutsOpen(!s.shortcutsOpen),
  "drawing.cancel": (s) => s.cancel(),
  "edit.delete": (s) => {
    // A picked Waypoint (#190): Delete removes it (every cable locked at that spot).
    const picked = routingStore.getState().picked;
    if (picked?.kind === "waypoint") return removeWaypoints(picked.ids);
    const edit = deleteEditFor(s.selection, s.plan);
    if (edit === null) return;
    // A removed corner is gone: the next one must not look picked.
    if (s.applyEdit(edit) === null) clearCorner();
  },
};

function run(binding: Binding, session: Session): boolean {
  if (binding.tool !== undefined) {
    session.setTool(binding.tool);
    return true;
  }
  const handler = HANDLERS[binding.id];
  if (handler === undefined) return false;
  handler(session);
  return true;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]") !== null;

/** Key presses on the document, through the keymap registry. */
export function useGlobalKeys() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Save works from inside a field too; the browser's own "save page" never makes sense here.
      const isSave = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s";
      if (isTyping(e.target) && !isSave) return;
      const session = sessionStore.getState();
      if (session.plan === null) return;
      // The merge dialog is open: Esc cancels the merge (and the edit that asked); nothing else.
      if (session.pendingMerge !== null) {
        if (e.key === "Escape") {
          e.preventDefault();
          session.cancelMerge();
        }
        return;
      }
      // The split dialog is open: Esc cancels the divider; every other key stays with the dialog.
      if (session.pendingSplit !== null) {
        if (e.key === "Escape") {
          e.preventDefault();
          session.cancelSplit();
        }
        return;
      }
      if (session.shortcutsOpen) {
        if (e.key === "Escape" || e.key === "?") {
          e.preventDefault();
          session.setShortcutsOpen(false);
        }
        return;
      }
      if (e.key === " ") {
        e.preventDefault();
        session.setSpaceHeld(true);
        return;
      }
      // Pick on plan (Switch links): Esc stops picking, and keeps the switch selected.
      if (e.key === "Escape" && stopLinkPick()) {
        e.preventDefault();
        return;
      }
      const binding = matchBinding(e, session.mode);
      // The armed tool sees every key first: Enter, Backspace, Esc and typed values while drawing.
      if (CANVAS_TOOLS[session.tool]?.key?.(e) === true) {
        e.preventDefault();
        return;
      }
      if (binding !== undefined && run(binding, session)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") sessionStore.getState().setSpaceHeld(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
    };
  }, []);
}
