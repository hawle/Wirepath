import { t } from "../messages/t.ts";
import { isDirty, useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./StatusBar.module.css";

/**
 * The save state in the status bar. A folder project says "Saved", "Saving…" or "Not saved:
 * <reason>" (with Retry and Download .zip). A zip project says nothing until a save fails: its
 * dot in the project menu marks unsaved changes.
 */
export function SaveStatus() {
  const kind = useSession((s) => s.storage?.kind);
  const saveError = useSession((s) => s.saveError);
  const diskChanged = useSession((s) => s.diskChanged);
  const saving = useSession((s) => s.saving);
  const unsaved = useSession(isDirty);
  const retrySave = useSession((s) => s.retrySave);
  const downloadZip = useSession((s) => s.downloadZip);

  if (kind !== "folder") {
    return saveError === null ? null : (
      <span className={styles.error}>{t("status.notSaved", { reason: saveError })}</span>
    );
  }
  if (saveError !== null || diskChanged) {
    return (
      <span className={styles.save}>
        <span className={styles.error}>
          {t("status.notSaved", { reason: saveError ?? t("save.diskChanged") })}
        </span>
        {saveError !== null && (
          <>
            <Button variant="link" onClick={() => void retrySave()}>
              {t("status.retry")}
            </Button>
            <Button variant="link" onClick={() => void downloadZip()}>
              {t("status.downloadZip")}
            </Button>
          </>
        )}
      </span>
    );
  }
  return <span aria-live="polite">{t(saving || unsaved ? "status.saving" : "status.saved")}</span>;
}
