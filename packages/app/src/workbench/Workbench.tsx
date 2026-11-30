import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { useGlobalKeys } from "../keymap/useGlobalKeys.ts";
import { Inspector } from "./Inspector.tsx";
import { ShortcutSheet } from "./ShortcutSheet.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { ToolRail } from "./ToolRail.tsx";
import { TopBar } from "./TopBar.tsx";
import styles from "./Workbench.module.css";

/** The editor: top bar, tool rail, canvas, inspector and status bar. */
export function Workbench() {
  useGlobalKeys();
  return (
    <div className={styles.workbench}>
      <TopBar />
      <ToolRail />
      <main className={styles.stage}>
        <PlanCanvas />
      </main>
      <Inspector />
      <StatusBar />
      <ShortcutSheet />
    </div>
  );
}
