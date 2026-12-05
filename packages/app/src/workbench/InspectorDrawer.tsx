import { useEffect } from "react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { t } from "../messages/t.ts";
import { routingStore } from "../routing/routingStore.ts";
import { sessionStore } from "../session/store.ts";
import { isDrawingTool } from "../tools/registry.ts";
import { Inspector } from "./Inspector.tsx";
import { layoutStore, useLayout } from "./layoutStore.ts";

/**
 * Selecting something, or arming a drawing tool (its options live in the Inspector), opens the
 * Inspector, and so does picking a run, Drill point, Crossing or box. Nothing closes it but its ×
 * and a swipe.
 */
function useOpenOnSelectOrTool() {
  useEffect(
    () =>
      sessionStore.subscribe((s, prev) => {
        const selected = s.selection !== prev.selection && s.selection.length > 0;
        const armed = s.tool !== prev.tool && isDrawingTool(s.tool);
        if ((selected || armed) && !layoutStore.getState().inspectorOpen)
          layoutStore.getState().setInspectorOpen(true);
        // A selection or another tool ends a route pick (#186): the Inspector shows one thing.
        if ((selected || s.tool !== prev.tool) && routingStore.getState().picked !== null)
          routingStore.getState().clearPick();
      }),
    [],
  );
  // A picked run, Drill point, Crossing or box opens it too.
  useEffect(
    () =>
      routingStore.subscribe((s, prev) => {
        if (s.picked !== null && s.picked !== prev.picked && !layoutStore.getState().inspectorOpen)
          layoutStore.getState().setInspectorOpen(true);
      }),
    [],
  );
}

/**
 * The Inspector as a drawer from the right, between the top bar and the bottom drawer's peek. The
 * Plan tab gives it its own column while it is open (the plan gets the full width while it is
 * closed). Its sections are the Inspector's registries
 * (`IDLE_SECTIONS`, `SELECTION_SECTIONS`). Non-modal: the plan stays usable and focus stays where
 * it is; Esc belongs to the tools, so only × and a swipe close it.
 */
export function InspectorDrawer() {
  const open = useLayout((s) => s.inspectorOpen);
  useOpenOnSelectOrTool();
  return (
    <Drawer
      open={open}
      onOpenChange={(next, details) => {
        if (next || details.reason === "close-press" || details.reason === "swipe")
          layoutStore.getState().setInspectorOpen(next);
      }}
      modal={false}
      disablePointerDismissal
      swipeDirection="right"
    >
      <DrawerContent
        initialFocus={false}
        finalFocus={false}
        className="top-(--bar-h)! bottom-[calc(var(--status-h)+var(--peek-h))]! w-(--inspector-w)! rounded-none border-0 border-l border-border shadow-lg [--drawer-inset:0px] dark:border-border"
      >
        <div className="flex h-9 shrink-0 items-center justify-between border-b pr-1 pl-3">
          <DrawerTitle className="text-xs font-medium text-muted-foreground">
            {t("inspector.label")}
          </DrawerTitle>
          <DrawerClose render={<Button variant="ghost" size="icon-sm" aria-label={t("inspector.close")} />}>
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          </DrawerClose>
        </div>
        <Inspector />
      </DrawerContent>
    </Drawer>
  );
}
