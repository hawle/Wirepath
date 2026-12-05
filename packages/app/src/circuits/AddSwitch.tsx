import { ADD_SWITCH_HEIGHT_MM } from "@wirepath/engine";
import { Cancel01Icon, PlusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createPortal } from "react-dom";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { formatLength } from "../units/length.ts";
import { addSwitches, addSwitchNote, dismissAddSwitchNote, showOnPlan, type Placed } from "./addSwitch.ts";

/** The inline Add switch action for one light, or for the lights of several rooms (one switch each). */
export function AddSwitchButton({
  lightIds,
  label = t("addSwitch.button"),
  ariaLabel,
  className,
  toast,
  onAdded,
}: {
  lightIds: readonly string[];
  label?: string;
  ariaLabel?: string;
  className?: string;
  /** False when the caller says what was added itself. */
  toast?: boolean;
  onAdded?: (placed: Placed[]) => void;
}) {
  const unit = useSession((s) => s.plan?.preferences.lengthUnit ?? "mm");
  const height = formatLength(ADD_SWITCH_HEIGHT_MM, unit);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={ariaLabel}
            className={cn(
              "inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs leading-4 font-semibold whitespace-nowrap text-foreground transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              className,
            )}
            onClick={(e) => {
              e.stopPropagation();
              const placed = addSwitches(lightIds, { toast });
              onAdded?.(placed);
            }}
          >
            <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2.25} className="size-3" />
            {label}
          </button>
        }
      />
      <TooltipContent className="max-w-64">
        {t(lightIds.length > 1 ? "addSwitch.tipMany" : "addSwitch.tip", { height })}
      </TooltipContent>
    </Tooltip>
  );
}

/** The confirmation: "Switch added in Garage, beside the door · Show on plan". */
export function AddSwitchToast() {
  const note = addSwitchNote((s) => s.note);
  if (note === null) return null;
  return createPortal(
    <div
      key={note.id}
      role="status"
      className="fixed bottom-12 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-xl border bg-popover py-2.5 pr-2 pl-3.5 text-[13px] leading-5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-200 animate-in fade-in-0 slide-in-from-bottom-2"
    >
      <span className="grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} className="size-3" />
      </span>
      <span>{note.text}</span>
      {note.deviceIds.length > 0 && (
        <>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="font-semibold underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
            onClick={() => showOnPlan(note.deviceIds)}
          >
            {t("addSwitch.showOnPlan")}
          </button>
        </>
      )}
      <button
        type="button"
        aria-label={t("addSwitch.dismiss")}
        className="ml-1 grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={dismissAddSwitchNote}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3.5" />
      </button>
    </div>,
    document.body,
  );
}
