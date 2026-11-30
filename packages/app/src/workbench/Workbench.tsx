import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { MergeRoomsDialog } from "../rooms/MergeRoomsDialog.tsx";
import { DiskChangedDialog } from "./DiskChangedDialog.tsx";
import { Inspector } from "./Inspector.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { TopBar } from "./TopBar.tsx";
import { useAutosave } from "./useAutosave.ts";
import { useLeaveWarning } from "./useLeaveWarning.ts";
import styles from "./Workbench.module.css";
import { PrototypeSwitcher, RailAndStage } from "../prototype3d/Variants.tsx";

/** The editor: top bar, tool rail, canvas, inspector and status bar. */
export function Workbench() {
  useGlobalKeys();
  useLeaveWarning();
  useAutosave();
  return (
    <div className={styles.workbench}>
      <TopBar />
      <RailAndStage />
      <Inspector />
      <StatusBar />
      <ShortcutSheet />
      <DiskChangedDialog />
      <MergeRoomsDialog />
      <PrototypeSwitcher />
    </div>
  );
}
