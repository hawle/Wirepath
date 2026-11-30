import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { ToolStatusText } from "../tools/ToolStatusText.tsx";
import { useToolHint } from "../tools/useToolHint.ts";
import { SaveStatus } from "./SaveStatus.tsx";
import { WarningsStatus } from "../warnings/WarningsStatus.tsx";
import styles from "./StatusBar.module.css";

/** The tool hint and the scale. Snap state, typed value, save state and warnings join as their tickets land. */
export function StatusBar() {
  const tool = useSession((s) => s.tool);
  const panning = useSession((s) => s.spaceHeld);
  const scale = useSession((s) => s.view.scale);
  const hint = useToolHint();

  return (
    <footer className={styles.status}>
      <span className={styles.hint}>{t(panning ? "hint.pan" : hint)}</span>
      <ToolStatusText />
      <SaveStatus />
      <span className={styles.num}>{t("status.scale", { pixels: Math.round(scale * 1000) })}</span>
      <WarningsStatus />
    </footer>
  );
}
