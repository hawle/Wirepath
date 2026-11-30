import { t } from "../messages/t.ts";
import { useToolStatus } from "./status.ts";
import styles from "./ToolStatusText.module.css";

/**
 * In the status bar: the snap the cursor is on, the value typed while drawing, and why the last
 * action was refused.
 */
export function ToolStatusText() {
  const typed = useToolStatus((s) => s.typed);
  const refusal = useToolStatus((s) => s.refusal);
  const snap = useToolStatus((s) => s.snap);
  return (
    <>
      {refusal !== null && (
        <span className={styles.refusal} role="status">
          {refusal}
        </span>
      )}
      {snap !== null && (
        <span className={styles.snap} role="status" aria-label={t("snap.label")}>
          {snap}
        </span>
      )}
      {typed !== "" && (
        <span className={styles.typed} aria-label={t("status.typed")}>
          {typed}
        </span>
      )}
    </>
  );
}
