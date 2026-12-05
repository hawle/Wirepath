import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { BINDINGS, currentPlatform, displayKeys } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { dismissPinToast, usePinDrag } from "./pinDrag.ts";

/**
 * "Pinned 3 cables · Undo ⌘Z" (#190), for a few seconds after a pin is added, moved or removed.
 * Undo takes back the whole drag, re-route included (one step).
 */
export function PinToast() {
  const toast = usePinDrag((s) => s.toast);
  if (toast === null) return null;
  const undo = BINDINGS.find((b) => b.id === "history.undo")!;
  return createPortal(
    <div
      key={toast.id}
      role="status"
      data-pin-toast=""
      className="fixed bottom-[calc(var(--status-h)+60px)] left-4 z-[60] flex items-center gap-2 rounded-xl border bg-popover py-1.5 pr-1.5 pl-3.5 text-[13px] leading-5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-200 animate-in fade-in-0 slide-in-from-bottom-2"
    >
      <span>{toast.text}</span>
      <span className="text-muted-foreground" aria-hidden="true">
        ·
      </span>
      <Button
        variant="ghost"
        size="xs"
        onClick={() => {
          dismissPinToast();
          sessionStore.getState().undo();
        }}
      >
        {t("pins.undo")} <Kbd>{displayKeys(undo, currentPlatform())}</Kbd>
      </Button>
      <button
        type="button"
        aria-label={t("pins.dismiss")}
        className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={dismissPinToast}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3.5" />
      </button>
    </div>,
    document.body,
  );
}
