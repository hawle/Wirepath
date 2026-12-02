import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { SplitRoomDialog } from "../rooms/SplitRoomDialog.tsx";
import { MergeRoomsDialog } from "../rooms/MergeRoomsDialog.tsx";
import { DiskChangedDialog } from "./DiskChangedDialog.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { TopBar } from "./TopBar.tsx";
import { useAutosave } from "./useAutosave.ts";
import { useLeaveWarning } from "./useLeaveWarning.ts";
import styles from "./Workbench.module.css";
import { TabBody } from "../prototypeWiring/Variants.tsx";
import { ThemeSwitcher } from "../prototypeWiring/ThemeSwitcher.tsx";

/** The editor: top bar, tool rail (or the 3D rail), the 2D and 3D panels, inspector and status bar. */
export function Workbench() {
  useGlobalKeys();
  useLeaveWarning();
  useAutosave();
  return (
    <div className={styles.workbench}>
      <TopBar />
      <TabBody />
      <StatusBar />
      <ShortcutSheet />
      <DiskChangedDialog />
      <MergeRoomsDialog />
      <SplitRoomDialog />
      <ThemeSwitcher />
    </div>
  );
}
