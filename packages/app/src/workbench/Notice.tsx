import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";

/** A one-off message over the canvas, such as "Upgraded", until the user dismisses it. */
export function Notice() {
  const notice = useSession((s) => s.notice);
  const dismiss = useSession((s) => s.dismissNotice);
  if (notice === null) return null;
  return (
    <Alert
      role="status"
      className="absolute bottom-3 left-1/2 z-10 flex w-auto max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-3 shadow-md"
    >
      <span>{t(notice)}</span>
      <Button variant="outline" size="sm" onClick={dismiss}>
        {t("notice.dismiss")}
      </Button>
    </Alert>
  );
}
