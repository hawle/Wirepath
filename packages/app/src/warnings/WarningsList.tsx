import { Alert02Icon, Shield01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Plan } from "@wirepath/engine";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { layoutStore } from "../workbench/layoutStore.ts";
import { activateWarning } from "./activate.ts";
import { FixButtons } from "./FixButtons.tsx";
import { isSafety, kindGroups } from "./list.ts";
import type { WarningEntry } from "./types.ts";
import { UnverifiedTag } from "./Unverified.tsx";

/** Where a Warning is, for the line under its text: the Level (and its attic), or the whole project. */
function whereOf(plan: Plan, entry: WarningEntry): string {
  const level = plan.levels.find((l) => l.id === entry.levelId);
  if (level === undefined) return t("warnings.project");
  return entry.mode === "attic" ? t("bar.levelAttic", { level: level.name }) : level.name;
}

/** The icon of a Warning: a shield for a Safety Warning (red), a triangle for a warning (amber), none for a note. */
export function SeverityIcon({ entry, className }: { entry: WarningEntry; className?: string }) {
  if (entry.warning.severity === "info") return null;
  return (
    <HugeiconsIcon
      icon={isSafety(entry) ? Shield01Icon : Alert02Icon}
      strokeWidth={2}
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", isSafety(entry) ? "text-destructive" : "text-warning", className)}
    />
  );
}

/**
 * One Warning in the list: its text (a click goes to the screen that shows it and selects its
 * objects, the same as a Circuit card's "Show on plan"), where it is, and its fixes.
 */
function WarningRow({ plan, entry }: { plan: Plan; entry: WarningEntry }) {
  const safety = isSafety(entry);
  return (
    <li
      className={cn(
        "flex flex-col gap-0.5 rounded-lg px-3 py-2",
        safety
          ? "bg-destructive/10 dark:bg-destructive/20"
          : entry.warning.severity === "warning"
            ? "bg-warning/15 dark:bg-warning/20"
            : "bg-muted/60",
      )}
    >
      <button
        type="button"
        className={cn(
          "flex w-full items-start gap-2 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          safety ? "text-destructive" : entry.warning.severity === "warning" && "text-warning-foreground",
        )}
        onClick={() => {
          layoutStore.getState().setWarningsOpen(false);
          activateWarning(entry, sessionStore);
        }}
      >
        <SeverityIcon entry={entry} className="mt-[3px]" />
        <span className="min-w-0 flex-1">
          {safety && <span className="font-semibold">{t("warnings.safety")} · </span>}
          {entry.text}
        </span>
        <UnverifiedTag entry={entry} />
      </button>
      <span
        className={cn(
          "text-xs leading-4 text-muted-foreground",
          entry.warning.severity !== "info" && "ml-[22px]",
        )}
      >
        {whereOf(plan, entry)}
      </span>
      <FixButtons entry={entry} className="ml-[22px]" />
    </li>
  );
}

/**
 * The Warnings list (PRD #256 stories 63–66): Safety Warnings first, then the rest, one group per
 * kind of Warning (`kindGroups`), each row with its fixes.
 */
export function WarningsList({ entries }: { entries: readonly WarningEntry[] }) {
  const plan = useSession((s) => s.plan);
  if (plan === null) return null;
  const groups = kindGroups(entries);
  if (groups.length === 0)
    return <p className="p-6 text-center text-muted-foreground">{t("warnings.empty")}</p>;
  return (
    <>
      {groups.map((group) => (
        <section
          key={`${group.ruleId}:${group.safety}`}
          aria-label={group.title}
          className="border-b px-4 py-3"
        >
          <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground/80">
            {group.title}
            <span className="font-normal text-muted-foreground">{group.entries.length}</span>
          </h3>
          <ul className="flex flex-col gap-1.5">
            {group.entries.map((entry) => (
              <WarningRow key={entry.key} plan={plan} entry={entry} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
