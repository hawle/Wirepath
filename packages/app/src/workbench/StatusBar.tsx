import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { ToolStatusText } from "../tools/ToolStatusText.tsx";
import { useToolHint } from "../tools/useToolHint.ts";
import { SaveStatus } from "./SaveStatus.tsx";
import { WarningsStatus } from "../warnings/WarningsStatus.tsx";
import styles from "./StatusBar.module.css";
import { useView3d, variantParam } from "../prototype3d/view3dStore.ts";

/** The tool hint and the scale. Snap state, typed value, save state and warnings join as their tickets land. */
export function StatusBar() {
  const tool = useSession((s) => s.tool);
  const panning = useSession((s) => s.spaceHeld);
  const scale = useSession((s) => s.view.scale);
  const hint = useToolHint();
  const in3d = useView3d((s) => (variantParam() === "A" && s.view === "3d") || (variantParam() === "D" && !s.show2d));

  return (
    <footer className={styles.status}>
      <span className={styles.hint}>{in3d ? "3D view: drag orbits, right-drag or Shift-drag pans, scroll zooms, F frames the selection, right-click lists what is under the cursor. Editing is in 2D." : t(panning ? "hint.pan" : hint)}</span>
      <ToolStatusText />
      <SaveStatus />
      {!in3d && <span className={styles.num}>{t("status.scale", { pixels: Math.round(scale * 1000) })}</span>}
      <WarningsStatus />
    </footer>
  );
}
