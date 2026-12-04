// PROTOTYPE (throwaway), round 9: the Add switch button and its confirmation toast.
import { createPortal } from "react-dom";
import { Cancel01Icon, PlusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { addSwitches, dismissNote, noteStore, showOnPlan } from "./addSwitch.ts";

/** A small inline "Add switch" action, for a light (or lights) with no switch. */
export function AddSwitchButton({
  lightIds,
  label = "Add switch",
  className,
  onAdded,
  toast,
}: {
  lightIds: string[];
  label?: string;
  className?: string;
  onAdded?: (placed: ReturnType<typeof addSwitches>) => void;
  toast?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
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
        {lightIds.length > 1
          ? "Adds a wall switch beside each room's door, 1050 mm high, and links it to that room's light. Drag one on the plan to move it."
          : "Adds a wall switch beside the room's door, 1050 mm high, and links it to the light. Drag it on the plan to move it."}
      </TooltipContent>
    </Tooltip>
  );
}

/** The confirmation: "Switch added in Garage, beside the door · Show on plan". */
export function AddSwitchToast() {
  const note = noteStore((s) => s.note);
  if (note === null) return null;
  return createPortal(
    <div
      key={note.id}
      role="status"
      className="fixed bottom-6 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-xl border bg-popover py-2.5 pr-2 pl-3.5 text-[13px] leading-5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 animate-in fade-in-0 slide-in-from-bottom-2 duration-200"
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
            Show on plan
          </button>
        </>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        className="ml-1 grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={dismissNote}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3.5" />
      </button>
    </div>,
    document.body,
  );
}
