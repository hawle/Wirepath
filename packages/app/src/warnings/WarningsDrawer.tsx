import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { countWarnings } from "./list.ts";
import { ConfirmRulesBanner } from "./Unverified.tsx";
import { WarningsList } from "./WarningsList.tsx";
import { useWarningEntries } from "./useWarnings.ts";

/**
 * The Warnings list as a drawer from the right, on every tab, between the top bar and the status
 * bar (and the bottom drawer's peek on the Plan tab). Non-modal, like the Inspector: the page stays
 * usable, and only × and the top bar button close it. The Plan tab gives it the Inspector's column.
 */
export function WarningsDrawer() {
  const open = useLayout((s) => s.warningsOpen);
  const onPlan = useLayout((s) => s.tab === "plan");
  const entries = useWarningEntries();
  return (
    <Drawer
      open={open}
      onOpenChange={(next, details) => {
        if (next || details.reason === "close-press" || details.reason === "swipe")
          layoutStore.getState().setWarningsOpen(next);
      }}
      modal={false}
      disablePointerDismissal
      swipeDirection="right"
    >
      <DrawerContent
        initialFocus={false}
        finalFocus={false}
        aria-label={t("warnings.open")}
        className={cn(
          "top-(--bar-h)! w-(--inspector-w)! rounded-none border-0 border-l border-border shadow-lg [--drawer-inset:0px] dark:border-border",
          onPlan ? "bottom-[calc(var(--status-h)+var(--peek-h))]!" : "bottom-(--status-h)!",
        )}
      >
        <div className="flex h-9 shrink-0 items-center justify-between border-b pr-1 pl-3">
          <DrawerTitle className="text-xs font-medium text-muted-foreground">
            {t("warnings.title", { count: countWarnings(entries) })}
          </DrawerTitle>
          <DrawerClose render={<Button variant="ghost" size="icon-sm" aria-label={t("warnings.close")} />}>
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          </DrawerClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto text-[13px] leading-5">
          <ConfirmRulesBanner entries={entries} />
          <WarningsList entries={entries} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
