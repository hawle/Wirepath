import { Alert02Icon, Shield01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { Tip } from "../ui/Tip.tsx";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { buttonTone, countWarnings } from "./list.ts";
import type { WarningEntry } from "./types.ts";
import { useWarningEntries } from "./useWarnings.ts";

/** "Warnings (n)" with its tone: red with a shield for a Safety Warning, amber for a warning, neutral otherwise. */
export function WarningsButtonFor({ entries }: { entries: readonly WarningEntry[] }) {
  const open = useLayout((s) => s.warningsOpen);
  const tone = buttonTone(entries);
  return (
    <Tip text={t("warnings.buttonTip")} side="bottom">
      <Button
        variant="ghost"
        className={cn(
          "gap-1.5",
          tone === "safety" && "text-destructive hover:text-destructive",
          tone === "warning" && "text-warning-foreground",
        )}
        data-tone={tone}
        aria-expanded={open}
        onClick={() => layoutStore.getState().setWarningsOpen(!open)}
      >
        <HugeiconsIcon
          icon={tone === "safety" ? Shield01Icon : Alert02Icon}
          strokeWidth={2}
          aria-hidden="true"
          className={tone === "none" ? "text-muted-foreground" : undefined}
        />
        {t("warnings.button", { count: countWarnings(entries) })}
      </Button>
    </Tip>
  );
}

/** The top bar's Warnings button, on every tab; it opens and closes the Warnings list. */
export function WarningsButton() {
  return <WarningsButtonFor entries={useWarningEntries()} />;
}
