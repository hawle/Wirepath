import { cn } from "@/lib/utils";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { SplitRoomDialog } from "../rooms/SplitRoomDialog.tsx";
import { MergeRoomsDialog } from "../rooms/MergeRoomsDialog.tsx";
import { DiskChangedDialog } from "./DiskChangedDialog.tsx";
import { Inspector } from "./Inspector.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { Stage } from "./Stage.tsx";
import { ToolRail } from "./ToolRail.tsx";
import { Rail3D } from "../view3d/controls.tsx";
import { useView3d } from "../view3d/view3dStore.ts";
import { TopBar } from "./TopBar.tsx";
import { useAutosave } from "./useAutosave.ts";
import { useLeaveWarning } from "./useLeaveWarning.ts";

/** The editor: top bar, tool rail (or the 3D rail), the 2D and 3D panels, inspector and status bar. */
export function Workbench() {
  useGlobalKeys();
  useLeaveWarning();
  useAutosave();
  const show2d = useView3d((s) => s.show2d);
  return (
    <div
      className={cn(
        "grid h-full grid-cols-[auto_minmax(0,1fr)_20rem] grid-rows-[var(--bar-h)_minmax(0,1fr)_var(--status-h)]",
        '[grid-template-areas:"bar_bar_bar""rail_stage_insp""status_status_status"]',
        "max-[60rem]:h-auto max-[60rem]:min-h-full max-[60rem]:grid-cols-[minmax(0,1fr)] max-[60rem]:grid-rows-[var(--bar-h)_62vh_auto_auto_auto]",
        'max-[60rem]:[grid-template-areas:"bar""stage""status""rail""insp"]',
      )}
    >
      <TopBar />
      {show2d ? <ToolRail /> : <Rail3D />}
      <Stage />
      <Inspector />
      <StatusBar />
      <ShortcutSheet />
      <DiskChangedDialog />
      <MergeRoomsDialog />
      <SplitRoomDialog />
    </div>
  );
}
