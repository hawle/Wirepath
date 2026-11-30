import { t } from "../messages/t.ts";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import type { WarningEntry } from "./types.ts";
import styles from "./SelectionWarnings.module.css";
import { useWarningEntries } from "./useWarnings.ts";

/** The Warnings that name any of the selected objects. */
export function warningsOfSelection(
  entries: readonly WarningEntry[],
  selection: readonly SelectionItem[],
): WarningEntry[] {
  const ids = new Set(selection.map((item) => item.id));
  return entries.filter((entry) => entry.warning.objectIds.some((id) => ids.has(id)));
}

/** The selection's Warnings as amber boxes (blue-grey notes for info), shown above its fields. */
export function SelectionWarningsList({ entries }: { entries: readonly WarningEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section className={styles.warnings} aria-label={t("warnings.inspector")}>
      {entries.map((entry) => (
        <p key={entry.key} className={entry.warning.severity === "info" ? styles.info : styles.warn}>
          {entry.text}
        </p>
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
