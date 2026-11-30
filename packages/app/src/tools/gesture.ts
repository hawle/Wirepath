import { applyEdit, EditError, type Edit } from "@wirepath/engine";
import type { Session } from "../session/store.ts";
import { committedPlan } from "../warnings/useWarnings.ts";

/**
 * A drawing tool's gesture as engine edits: while drawing, the tool previews the edit its shape
 * so far would make; finishing commits it as one undo step; cancelling goes back. The preview is
 * the engine's own result (Walls paired and all), applied to the Plan the gesture began from.
 */

/**
 * Show `edit` applied to the gesture's base, opening the gesture first. `null` shows the base
 * itself (nothing drawn yet). Returns the engine's reason when it refuses the edit; the screen
 * then shows the base.
 */
export function previewEdit(session: Session, edit: Edit | null): string | null {
  const base = committedPlan(session);
  if (base === null) return null;
  session.beginGesture();
  if (edit === null) {
    session.previewPlan(base);
    return null;
  }
  try {
    session.previewPlan(applyEdit(base, edit));
    return null;
  } catch (e) {
    if (!(e instanceof EditError)) throw e;
    session.previewPlan(base);
    return e.message;
  }
}

/**
 * Finish the gesture with `edit`: one undo step. When the engine refuses it, the gesture is
 * dropped and its reason returned.
 */
export function commitEdit(session: Session, edit: Edit): string | null {
  const refusal = previewEdit(session, edit);
  if (refusal === null) session.endGesture();
  else session.cancelGesture();
  return refusal;
}

/** Drop the gesture and go back to the Plan it began from. */
export function cancelEdit(session: Session): void {
  session.cancelGesture();
}
