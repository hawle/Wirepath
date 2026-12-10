import { isSafety } from "./list.ts";
import type { WarningEntry } from "./types.ts";

/** How a Warning reads: a Safety Warning, a warning, or a plain note. */
export type WarningTone = "safety" | "warning" | "note";

export const toneOf = (entry: WarningEntry): WarningTone =>
  isSafety(entry) ? "safety" : entry.warning.severity === "warning" ? "warning" : "note";

/** The background of a Warning's row or note, light and dark. */
export const TONE_BOX: Record<WarningTone, string> = {
  safety: "bg-destructive/10 dark:bg-destructive/20",
  warning: "bg-warning/15 dark:bg-warning/20",
  note: "bg-muted/60",
};

/** The text colour of a Warning's line. */
export const TONE_TEXT: Record<WarningTone, string> = {
  safety: "text-destructive",
  warning: "text-warning-foreground",
  note: "",
};
