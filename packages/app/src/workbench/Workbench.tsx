import { useEffect } from "react";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { t } from "../messages/t.ts";
import { SplitRoomDialog } from "../rooms/SplitRoomDialog.tsx";
import { MergeRoomsDialog } from "../rooms/MergeRoomsDialog.tsx";
import { sessionStore } from "../session/store.ts";
import { isDrawingTool } from "../tools/registry.ts";
import { DiskChangedDialog } from "./DiskChangedDialog.tsx";
import { layoutStore, resetLayout, useLayout } from "./layoutStore.ts";
import { mainTabId } from "./MainTabs.tsx";
import { PlanTab } from "./PlanTab.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { TopBar } from "./TopBar.tsx";
import { useAutosave } from "./useAutosave.ts";
import { useLeaveWarning } from "./useLeaveWarning.ts";

/** Arming a drawing tool (by key or from a Warning row) on another tab goes back to Plan. */
function useToolShowsPlan() {
  useEffect(
    () =>
      sessionStore.subscribe((s, prev) => {
        if (s.tool === prev.tool || !isDrawingTool(s.tool)) return;
        if (layoutStore.getState().tab !== "plan") layoutStore.getState().setTab("plan");
      }),
    [],
  );
}

/** A tab whose page comes in a later ticket. */
function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/**
 * The editor: the top bar (with the main tabs), the tab's page and the status bar. The Circuits
 * and Circuit diagram tickets put their pages in place of the placeholders.
 */
export function Workbench() {
  useGlobalKeys();
  useLeaveWarning();
  useAutosave();
  useToolShowsPlan();
  // A project opens on the Plan tab, the Inspector closed, the bottom drawer peeking, nothing isolated.
  useEffect(resetLayout, []);
  const tab = useLayout((s) => s.tab);
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[var(--bar-h)_minmax(0,1fr)_var(--status-h)] [grid-template-areas:'bar''page''status']">
      <TopBar />
      <div role="tabpanel" aria-labelledby={mainTabId(tab)} className="min-h-0 min-w-0 [grid-area:page]">
        {tab === "plan" ? (
          <PlanTab />
        ) : tab === "circuits" ? (
          <Placeholder title={t("tabs.circuits")} text={t("tabs.circuitsEmpty")} />
        ) : (
          <Placeholder title={t("tabs.diagram")} text={t("tabs.diagramEmpty")} />
        )}
      </div>
      <StatusBar />
      <ShortcutSheet />
      <DiskChangedDialog />
      <MergeRoomsDialog />
      <SplitRoomDialog />
    </div>
  );
}
