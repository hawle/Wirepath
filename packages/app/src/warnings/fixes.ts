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

/**
 * The fix's button text: `warningFix.<fix id>` in the catalog, filled from the fix's `params` (a
 * test keeps a text for every engine fix; the engine's English label only for an unknown id).
 */
export function fixLabel(fix: WarningFix): string {
  const one = fix.id === "delete-waypoints" && fix.params?.count === 1;
  const key = one ? "warningFix.delete-waypoints.one" : `warningFix.${fix.id}`;
  return key in en ? t(key as MessageKey, fix.params) : fix.label;
}

/** Apply the fix to the session's Plan. Returns why it was refused, or null when it applied. */
export function applyFix(fix: WarningFix, store: StoreApi<Session>): string | null {
  return store.getState().applyEdit(fix.edit);
}
