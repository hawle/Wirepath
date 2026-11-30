import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { ToolStatusText } from "../tools/ToolStatusText.tsx";
import { useToolHint } from "../tools/useToolHint.ts";
import { SaveStatus } from "./SaveStatus.tsx";
import { WarningsStatus } from "../warnings/WarningsStatus.tsx";
import { useView3d } from "../view3d/view3dStore.ts";
import styles from "./StatusBar.module.css";

/** The tool hint and the scale (the 3D camera hint instead while 2D is off). Snap state, typed value, save state and warnings join as their tickets land. */
export function StatusBar() {
  const tool = useSession((s) => s.tool);
  const panning = useSession((s) => s.spaceHeld);
  const scale = useSession((s) => s.view.scale);
  const hint = useToolHint();
  const only3d = useView3d((s) => !s.show2d);

  return (
    <footer className={styles.status}>
      <span className={styles.hint}>{t(only3d ? "hint.camera" : panning ? "hint.pan" : hint)}</span>
      <ToolStatusText />
      <SaveStatus />
      {!only3d && (
        <span className={styles.num}>{t("status.scale", { pixels: Math.round(scale * 1000) })}</span>
      )}
      <WarningsStatus />
    </footer>
  );
}
