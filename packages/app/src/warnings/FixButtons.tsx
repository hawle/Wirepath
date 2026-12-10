import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { applyFix, fixLabel } from "./fixes.ts";
import type { WarningEntry } from "./types.ts";

/** The look of a fix: bold text with a thin underline, like a link, in the Warning's own row. */
export const fixLinkClass =
  "h-auto px-0 font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground";

/**
 * One button per fix a Warning offers (at most two). A click applies the fix's Plan edit: one undo
 * step, and the Warning goes when the rule holds again. `children` come after the fixes (the
 * "Show on plan" link of a card). Nothing renders when there is nothing to show.
 */
export function FixButtons({
  entry,
  className,
  children,
}: {
  entry: WarningEntry;
  className?: string;
  children?: React.ReactNode;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const fixes = entry.warning.suggestedFix ?? [];
  if (fixes.length === 0 && children === undefined) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3", className)}>
      {fixes.map((fix) => (
        <Button
          key={fix.id}
          variant="link"
          size="sm"
          className={fixLinkClass}
          onClick={() => setRefused(applyFix(fix, sessionStore))}
        >
          {fixLabel(fix)}
        </Button>
      ))}
      {children}
      {refused !== null && (
        <span role="alert" className="basis-full text-xs text-destructive">
          {t("warnings.fixFailed", { reason: refused })}
        </span>
      )}
    </div>
  );
}
