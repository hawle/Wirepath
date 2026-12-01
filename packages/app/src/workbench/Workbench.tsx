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
import styles from "./Workbench.module.css";
import { InspectorA, PrototypeSwitcher, StageB, StageC, variantParam } from "../prototypeWiring/Variants.tsx";

/** The editor: top bar, tool rail (or the 3D rail), the 2D and 3D panels, inspector and status bar. */
export function Workbench() {
  useGlobalKeys();
  useLeaveWarning();
  useAutosave();
  const show2d = useView3d((s) => s.show2d);
  return (
    <div className={styles.workbench}>
      <TopBar />
      {show2d ? <ToolRail /> : <Rail3D />}
      {variantParam() === "B" ? <StageB /> : variantParam() === "C" ? <StageC /> : <Stage />}
      {variantParam() === "A" ? <InspectorA /> : <Inspector />}
      <StatusBar />
      <ShortcutSheet />
      <DiskChangedDialog />
      <MergeRoomsDialog />
      <SplitRoomDialog />
      <PrototypeSwitcher />
    </div>
  );
}
