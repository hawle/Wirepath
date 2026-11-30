import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { SplitRoomDialog } from "../rooms/SplitRoomDialog.tsx";
import { MergeRoomsDialog } from "../rooms/MergeRoomsDialog.tsx";
import { DiskChangedDialog } from "./DiskChangedDialog.tsx";
import { Inspector } from "./Inspector.tsx";
import { Notice } from "./Notice.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { ToolRail } from "./ToolRail.tsx";
import { TopBar } from "./TopBar.tsx";
import { useAutosave } from "./useAutosave.ts";
import { useLeaveWarning } from "./useLeaveWarning.ts";
import styles from "./Workbench.module.css";

/** The editor: top bar, tool rail, canvas, inspector and status bar. */
export function Workbench() {
  useGlobalKeys();
  useLeaveWarning();
  useAutosave();
  return (
    <div className={styles.workbench}>
      <TopBar />
      <ToolRail />
      <main className={styles.stage}>
        <PlanCanvas />
        <Notice />
      </main>
      <Inspector />
      <StatusBar />
      <ShortcutSheet />
      <DiskChangedDialog />
      <MergeRoomsDialog />
      <SplitRoomDialog />
    </div>
  );
}
