import { Alert, AlertDescription } from "@/components/ui/alert";
import { t } from "../messages/t.ts";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import type { WarningEntry } from "./types.ts";
import { useWarningEntries } from "./useWarnings.ts";

/** The Warnings that name any of the selected objects. */
export function warningsOfSelection(
  entries: readonly WarningEntry[],
  selection: readonly SelectionItem[],
): WarningEntry[] {
  const ids = new Set(selection.map((item) => item.id));
  return entries.filter((entry) => entry.warning.objectIds.some((id) => ids.has(id)));
}

/** The selection's Warnings as alerts (a plain card for info), shown above its fields. */
export function SelectionWarningsList({ entries }: { entries: readonly WarningEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 p-3 pb-0" aria-label={t("warnings.inspector")}>
      {entries.map((entry) => (
        // role "note": these are standing facts, not announcements (errors use role "alert").
        <Alert
          key={entry.key}
          role="note"
          variant={entry.warning.severity === "info" ? "default" : "destructive"}
        >
          <AlertDescription className={entry.warning.severity === "info" ? undefined : "text-current"}>
            {entry.text}
          </AlertDescription>
        </Alert>
      ))}
    </section>
  );
}

/** The inspector's Warnings section: nothing when nothing is selected or the selection is fine. */
export function SelectionWarnings() {
  const selection = useSession((s) => s.selection);
  const entries = useWarningEntries();
  return <SelectionWarningsList entries={warningsOfSelection(entries, selection)} />;
}
