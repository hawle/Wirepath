import { useRef } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";

/**
 * plan.json changed on disk since the last save. Autosave is stopped; the choice is Reload from
 * disk (the disk's Plan replaces the Working state) or Keep mine (save over the disk).
 */
export function DiskChangedDialog() {
  const diskChanged = useSession((s) => s.diskChanged);
  const reload = useSession((s) => s.reloadFromDisk);
  const keepMine = useSession((s) => s.keepMine);
  const first = useRef<HTMLButtonElement>(null);

  // Only the two buttons close it: Esc and an outside click leave the question open.
  return (
    <AlertDialog open={diskChanged}>
      <AlertDialogContent initialFocus={first} className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("diskChanged.title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("diskChanged.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction ref={first} variant="outline" onClick={() => void reload()}>
            {t("diskChanged.reload")}
          </AlertDialogAction>
          <AlertDialogAction variant="outline" onClick={() => void keepMine()}>
            {t("diskChanged.keep")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
