import { t } from "../messages/t.ts";

/** Why a save failed, in words for "Not saved: <reason>". */
export function describeSaveError(error: unknown): string {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "DiskChangedError") return t("save.diskChanged");
  if (name === "NotAllowedError" || name === "SecurityError") return t("save.noPermission");
  if (name === "QuotaExceededError") return t("save.diskFull");
  if (name === "NotFoundError") return t("save.folderGone");
  return error instanceof Error ? error.message : String(error);
}
