import { t } from "../messages/t.ts";
import styles from "./Wordmark.module.css";

/** The Wirepath wordmark: "wirepath" in lower case, the dot of the i drawn as an accent junction box. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label={t("app.name")}
      className={[styles.wordmark, className].filter(Boolean).join(" ")}
    >
      <span aria-hidden="true">
        w<span className={styles.i}>ı</span>repath
      </span>
    </span>
  );
}
