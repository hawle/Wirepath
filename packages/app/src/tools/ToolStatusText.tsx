import { t } from "../messages/t.ts";
import { useToolStatus } from "./status.ts";

/**
 * In the status bar: the snap the cursor is on, the value typed while drawing, and why the last
 * action was refused, or a one-time notice about it.
 */
export function ToolStatusText() {
  const typed = useToolStatus((s) => s.typed);
  const refusal = useToolStatus((s) => s.refusal);
  const snap = useToolStatus((s) => s.snap);
  const notice = useToolStatus((s) => s.notice);
  return (
    <>
      {notice !== null && (
        <span className="truncate text-foreground" role="status">
          {notice}
        </span>
      )}
      {refusal !== null && (
        <span className="truncate text-warning-foreground" role="status">
          {refusal}
        </span>
      )}
      {snap !== null && (
        <span className="whitespace-nowrap text-primary" role="status" aria-label={t("snap.label")}>
          {snap}
        </span>
      )}
      {typed !== "" && (
        <span className="whitespace-nowrap text-foreground tabular-nums" aria-label={t("status.typed")}>
          {typed}
        </span>
      )}
    </>
  );
}
