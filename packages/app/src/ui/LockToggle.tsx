import { SquareLock02Icon, SquareUnlock02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Tip } from "./Tip.tsx";

/**
 * The padlock beside a proposed value (PRD #256): closed when the user set it, so the proposal
 * keeps it (a click unlocks); open when the proposal may change it (a click locks it as it is).
 * Hovering shows the other padlock.
 */
export function LockToggle({
  locked,
  onLock,
  onUnlock,
  lockLabel,
  unlockLabel,
  lockedTip,
  unlockedTip,
}: {
  locked: boolean;
  onLock: () => void;
  onUnlock: () => void;
  lockLabel: string;
  unlockLabel: string;
  lockedTip: string;
  unlockedTip: string;
}) {
  return (
    <Tip text={locked ? lockedTip : unlockedTip}>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={locked ? unlockLabel : lockLabel}
        aria-pressed={locked}
        data-locked={locked}
        className={cn("group/lock shrink-0", !locked && "text-muted-foreground/60 hover:text-foreground")}
        onClick={locked ? onUnlock : onLock}
      >
        {/* Hovering shows the other state: what a click makes of it. */}
        <HugeiconsIcon
          icon={locked ? SquareLock02Icon : SquareUnlock02Icon}
          strokeWidth={locked ? 2.5 : 2}
          className="size-3.5 group-hover/lock:hidden"
        />
        <HugeiconsIcon
          icon={locked ? SquareUnlock02Icon : SquareLock02Icon}
          strokeWidth={locked ? 2 : 2.5}
          aria-hidden="true"
          className="hidden size-3.5 group-hover/lock:block"
        />
      </Button>
    </Tip>
  );
}
