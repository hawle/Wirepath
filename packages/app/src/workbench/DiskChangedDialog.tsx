import { useEffect, useRef } from "react";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./DiskChangedDialog.module.css";

/**
 * plan.json changed on disk since the last save. Autosave is stopped; the choice is Reload from
 * disk (the disk's Plan replaces the Working state) or Keep mine (save over the disk).
 */
export function DiskChangedDialog() {
  const diskChanged = useSession((s) => s.diskChanged);
  const reload = useSession((s) => s.reloadFromDisk);
  const keepMine = useSession((s) => s.keepMine);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (diskChanged) first.current?.focus();
  }, [diskChanged]);

  if (!diskChanged) return null;
  return (
    <div className={styles.backdrop}>
      <div
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="disk-changed-title"
      >
        <h1 id="disk-changed-title">{t("diskChanged.title")}</h1>
        <p>{t("diskChanged.body")}</p>
        <div className={styles.actions}>
          <Button ref={first} variant="line" onClick={() => void reload()}>
            {t("diskChanged.reload")}
          </Button>
          <Button variant="line" onClick={() => void keepMine()}>
            {t("diskChanged.keep")}
          </Button>
        </div>
      </div>
    </div>
  );
}
