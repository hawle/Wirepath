import type { WarningFix } from "@wirepath/engine";
import type { StoreApi } from "zustand";
import { en } from "../messages/en.ts";
import { t, type MessageKey } from "../messages/t.ts";
import type { Session } from "../session/store.ts";

/*
 * A Warning's fixes (`Warning.suggestedFix`, at most two): each is one Plan edit from the engine.
 * Applying one is one `applyEdit`, so one undo step (a `batch` edit is still one). The Warning
 * goes when the edit makes the rule hold; nothing else here needs to know the rule.
 */

/** The fix's button text: `warningFix.<fix id>` in the catalog, else the engine's English label. */
export function fixLabel(fix: WarningFix): string {
  const key = `warningFix.${fix.id}`;
  return key in en ? t(key as MessageKey) : fix.label;
}

/** Apply the fix to the session's Plan. Returns why it was refused, or null when it applied. */
export function applyFix(fix: WarningFix, store: StoreApi<Session>): string | null {
  return store.getState().applyEdit(fix.edit);
}
