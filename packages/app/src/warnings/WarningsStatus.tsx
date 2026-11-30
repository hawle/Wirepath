import { useEffect, useRef, useState } from "react";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { activateWarning } from "./activate.ts";
import { countsFor, groupEntries } from "./entries.ts";
import { useWarningEntries } from "./useWarnings.ts";
import styles from "./WarningsStatus.module.css";

/** The count text of the status bar: "2 warnings, 1 note", or "No warnings". */
function countLabel(warnings: number, notes: number): string {
  if (warnings + notes === 0) return t("warnings.none");
  return [
    warnings > 0 ? t(warnings === 1 ? "warnings.warning" : "warnings.warnings", { count: warnings }) : "",
    notes > 0 ? t(notes === 1 ? "warnings.note" : "warnings.notes", { count: notes }) : "",
  ]
    .filter((part) => part !== "")
    .join(", ");
}

/**
 * The warnings count at the end of the status bar. It opens a list grouped by Level; a row goes to
 * the Warning's Level and mode, then selects and pans to its objects or runs the rule's own action.
 */
export function WarningsStatus() {
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    // Capture and stop, so Esc closes the list before it reaches the global keys.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  if (plan === null) return null;
  const { warnings, notes } = countsFor(entries);
  const groups = groupEntries(plan, entries);

  return (
    <span ref={root} className={styles.root}>
      <button
        type="button"
        className={warnings > 0 ? styles.count : styles.countQuiet}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {countLabel(warnings, notes)}
      </button>
      {open && (
        <div className={styles.popover} role="dialog" aria-label={t("warnings.open")}>
          {groups.length === 0 && <p className={styles.empty}>{t("warnings.empty")}</p>}
          {groups.map((group) => (
            <section key={`${group.levelId}:${group.mode}`} aria-label={group.title}>
              <h3>{group.title}</h3>
              <ul>
                {group.entries.map((entry) => (
                  <li key={entry.key}>
                    <button
                      type="button"
                      className={styles.row}
                      onClick={() => {
                        setOpen(false);
                        activateWarning(entry, sessionStore);
                      }}
                    >
                      <span>{entry.text}</span>
                      <span className={entry.warning.severity === "info" ? styles.info : styles.warn}>
                        {t(
                          entry.warning.severity === "info"
                            ? "warnings.severityInfo"
                            : "warnings.severityWarning",
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </span>
  );
}
