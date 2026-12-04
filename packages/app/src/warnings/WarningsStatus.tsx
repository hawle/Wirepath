import { cn } from "@/lib/utils";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { activateWarning } from "./activate.ts";
import { countsFor, groupEntries } from "./entries.ts";
import { useWarningEntries } from "./useWarnings.ts";
import { useEscapeShield } from "../ui/useEscapeShield.ts";

/** The count text of the status bar: "2 warnings, 1 note", or "No warnings". */
function countLabel(warnings: number, notes: number): string {
  if (warnings + notes === 0) return t("warnings.none");
  return [
    warnings > 0 ? t(warnings === 1 ? "warnings.warning" : "warnings.warnings", { count: warnings }) : "",
    notes > 0 ? t(notes === 1 ? "warnings.note" : "warnings.notes", { count: notes }) : "",
  ]
    .filter((part) => part !== "")
    .join(", ");
}

/**
 * The warnings count at the end of the status bar. It opens a list grouped by Level; a row goes to
 * the Warning's Level and mode, then selects and pans to its objects or runs the rule's own action.
 */
export function WarningsStatus() {
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
  const [open, setOpen] = useState(false);
  useEscapeShield(open, () => setOpen(false));

  if (plan === null) return null;
  const { warnings, notes } = countsFor(entries);
  const groups = groupEntries(plan, entries);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className={cn(
              "underline underline-offset-2",
              warnings > 0 ? "text-foreground" : "text-muted-foreground no-underline",
            )}
          />
        }
      >
        {countLabel(warnings, notes)}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className="w-[360px] max-w-[calc(100vw-1.5rem)] gap-0 p-0 whitespace-normal"
        aria-label={t("warnings.open")}
      >
        <ScrollArea className="max-h-[60vh]">
          <div className="flex max-h-[60vh] flex-col gap-2 p-2">
            {groups.length === 0 && <p className="text-muted-foreground">{t("warnings.empty")}</p>}
            {groups.map((group) => (
              <section key={`${group.levelId}:${group.mode}`} aria-label={group.title}>
                <h3 className="mb-1 text-muted-foreground">{group.title}</h3>
                <ul className="flex flex-col gap-px">
                  {group.entries.map((entry) => (
                    <li key={entry.key}>
                      <Button
                        variant="ghost"
                        className="h-auto min-h-8 w-full justify-between gap-2 py-1 text-left whitespace-normal"
                        onClick={() => {
                          setOpen(false);
                          activateWarning(entry, sessionStore);
                        }}
                      >
                        <span>{entry.text}</span>
                        <Badge variant={entry.warning.severity === "info" ? "secondary" : "outline"}>
                          {t(
                            entry.warning.severity === "info"
                              ? "warnings.severityInfo"
                              : "warnings.severityWarning",
                          )}
                        </Badge>
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
