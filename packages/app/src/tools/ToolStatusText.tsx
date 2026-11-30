import { t } from "../messages/t.ts";
import { useToolStatus } from "./status.ts";
import styles from "./ToolStatusText.module.css";

/** In the status bar: the value typed while drawing, and why the last action was refused. */
export function ToolStatusText() {
  const typed = useToolStatus((s) => s.typed);
  const refusal = useToolStatus((s) => s.refusal);
  return (
    <>
      {refusal !== null && (
        <span className={styles.refusal} role="status">
          {refusal}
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
