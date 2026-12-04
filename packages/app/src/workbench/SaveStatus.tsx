import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import { isDirty, useSession } from "../session/store.ts";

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
      <span className="text-destructive">{t("status.notSaved", { reason: saveError })}</span>
    );
  }
  if (saveError !== null || diskChanged) {
    return (
      <span className="inline-flex items-center gap-2">
        <span className="text-destructive">
          {t("status.notSaved", { reason: saveError ?? t("save.diskChanged") })}
        </span>
        {saveError !== null && (
          <>
            <Button variant="ghost" size="xs" onClick={() => void retrySave()}>
              {t("status.retry")}
            </Button>
            <Button variant="ghost" size="xs" onClick={() => void downloadZip()}>
              {t("status.downloadZip")}
            </Button>
          </>
        )}
      </span>
    );
  }
  const state = saving || unsaved ? "status.saving" : "status.saved";
  return (
    <span aria-live="polite" key={state} className="animate-in duration-300 fade-in-0">
      {t(state)}
    </span>
  );
}
