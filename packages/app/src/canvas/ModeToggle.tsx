import { t } from "../messages/t.ts";
import { isTopLevel } from "../session/levels.ts";
import { useSession } from "../session/store.ts";
import styles from "./ModeToggle.module.css";

/** Floor / Attic, top left of the canvas. The attic belongs to the top Level. */
export function ModeToggle() {
  const mode = useSession((s) => s.mode);
  const setMode = useSession((s) => s.setMode);
  const hasAttic = useSession((s) => s.plan !== null && isTopLevel(s.plan, s.activeLevelId));

  return (
    <div className={styles.toggle} role="group" aria-label={t("canvas.modeLabel")}>
      <button type="button" aria-pressed={mode === "floor"} onClick={() => setMode("floor")}>
        {t("canvas.floor")}
      </button>
      <button
        type="button"
        aria-pressed={mode === "attic"}
        disabled={!hasAttic}
        onClick={() => setMode("attic")}
      >
        {t("canvas.attic")}
      </button>
    </div>
  );
}
