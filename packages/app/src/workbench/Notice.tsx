import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./Notice.module.css";

/** A one-off message over the canvas, such as "Upgraded", until the user dismisses it. */
export function Notice() {
  const notice = useSession((s) => s.notice);
  const dismiss = useSession((s) => s.dismissNotice);
  if (notice === null) return null;
  return (
    <div role="status" className={styles.notice}>
      <span>{t(notice)}</span>
      <Button variant="link" onClick={dismiss}>
        {t("notice.dismiss")}
      </Button>
    </div>
  );
}
