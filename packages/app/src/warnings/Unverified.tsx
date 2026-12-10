import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { projectSettingsStore } from "../settings/projectSettingsStore.ts";
import { layoutStore } from "../workbench/layoutStore.ts";
import { Tip } from "../ui/Tip.tsx";
import type { WarningEntry } from "./types.ts";

/*
 * Unverified rules (PRD #256 story 69): a Warning from a `verify` rule the project has not
 * confirmed carries a dashed "Unverified" tag, and the Warnings list shows a Confirm rules banner
 * that opens Project settings → Rules, where each rule is confirmed.
 */

/** The dashed "Unverified" mark itself (a Warning's tag, a rule's state in Project settings → Rules). */
export function UnverifiedMark(props: ComponentProps<"span">) {
  return (
    <span
      {...props}
      className={cn(
        "inline-flex h-4 shrink-0 items-center rounded-sm border border-dashed border-foreground/30 px-1 text-[10px] leading-3 font-medium tracking-wide text-muted-foreground uppercase",
        props.className,
      )}
    >
      {t("warnings.unverified")}
    </span>
  );
}

/** The dashed "Unverified" tag of a Warning, with why in a Tooltip. Nothing for a verified one. */
export function UnverifiedTag({ entry }: { entry: WarningEntry }) {
  if (entry.warning.unverified !== true) return null;
  return (
    <Tip text={<span className="block max-w-64">{t("warnings.unverifiedTip")}</span>}>
      <UnverifiedMark data-unverified="" />
    </Tip>
  );
}

/** The Warnings list's banner while any Warning is Unverified: Confirm rules opens Project settings → Rules. */
export function ConfirmRulesBanner({ entries }: { entries: readonly WarningEntry[] }) {
  if (!entries.some((e) => e.warning.unverified === true)) return null;
  return (
    <div
      role="note"
      className="flex items-center gap-3 border-b bg-muted/40 px-4 py-2.5 text-xs leading-4 text-muted-foreground"
    >
      <span className="flex-1">{t("warnings.confirmBanner")}</span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          layoutStore.getState().setWarningsOpen(false);
          projectSettingsStore.getState().openAt("rules");
        }}
      >
        {t("warnings.confirmRules")}
      </Button>
    </div>
  );
}
