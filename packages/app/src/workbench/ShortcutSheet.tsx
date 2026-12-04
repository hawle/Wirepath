import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { bindingsInGroup, currentPlatform, displayKeys, type BindingGroup } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import type { MessageKey } from "../messages/t.ts";
import { useSession } from "../session/store.ts";

const GROUPS: readonly [BindingGroup, MessageKey][] = [
  ["floorTools", "keys.floorTools"],
  ["atticTools", "keys.atticTools"],
  ["drawing", "keys.drawing"],
  ["everywhere", "keys.everywhere"],
];

/** The `?` sheet: every key of the keymap registry, by group. */
export function ShortcutSheet() {
  const open = useSession((s) => s.shortcutsOpen);
  const setOpen = useSession((s) => s.setShortcutsOpen);
  const closeButton = useRef<HTMLButtonElement>(null);
  const platform = currentPlatform();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        initialFocus={closeButton}
        className="max-h-[86vh] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader className="flex-row items-baseline justify-between gap-2">
          <DialogTitle>{t("keys.sheetTitle")}</DialogTitle>
          <Button ref={closeButton} variant="outline" onClick={() => setOpen(false)}>
            {t("keys.close")}
          </Button>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-6 min-[60rem]:grid-cols-2">
          {GROUPS.map(([group, title]) => (
            <section key={group} className="flex flex-col content-start gap-2" aria-label={t(title)}>
              <h3 className="font-medium">{t(title)}</h3>
              <ul className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-muted-foreground">
                {bindingsInGroup(group).map((binding) => (
                  <li key={binding.id} className="col-span-2 grid grid-cols-subgrid items-start">
                    <span>
                      <Kbd>{displayKeys(binding, platform)}</Kbd>
                    </span>
                    <span>{t(binding.label)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
