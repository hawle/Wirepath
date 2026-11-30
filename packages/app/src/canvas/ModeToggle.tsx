import { t } from "../messages/t.ts";
import { isTopLevel } from "../session/levels.ts";
import { useSession } from "../session/store.ts";
import { countsFor } from "../warnings/entries.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import styles from "./ModeToggle.module.css";

/** Floor / Attic, top left of the canvas. The attic belongs to the top Level. */
export function ModeToggle() {
  const mode = useSession((s) => s.mode);
  const setMode = useSession((s) => s.setMode);
  const hasAttic = useSession((s) => s.plan !== null && isTopLevel(s.plan, s.activeLevelId));

  const entries = useWarningEntries();
  const levelId = useSession((s) => s.activeLevelId);
  // Warnings of the view that is not showing: a count on its button.
  const otherMode = mode === "floor" ? "attic" : "floor";
  const other = levelId === null ? 0 : countsFor(entries, { levelId, mode: otherMode }).warnings;
  const badge = other > 0 && (
    <span className={styles.badge} title={t("warnings.otherMode", { count: other })}>
      {other}
    </span>
  );

  return (
    <div className={styles.toggle} role="group" aria-label={t("canvas.modeLabel")}>
      <button type="button" aria-pressed={mode === "floor"} onClick={() => setMode("floor")}>
        {t("canvas.floor")}
        {mode === "attic" && badge}
      </button>
      <button
        type="button"
        aria-pressed={mode === "attic"}
        disabled={!hasAttic}
        onClick={() => setMode("attic")}
      >
        {t("canvas.attic")}
        {mode === "floor" && badge}
      </button>
    </div>
  );
}
