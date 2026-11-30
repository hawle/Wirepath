import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { WarningsStatus } from "../warnings/WarningsStatus.tsx";
import styles from "./StatusBar.module.css";

/** The tool hint and the scale. Snap state, typed value, save state and warnings join as their tickets land. */
export function StatusBar() {
  const tool = useSession((s) => s.tool);
  const panning = useSession((s) => s.spaceHeld);
  const scale = useSession((s) => s.view.scale);
  const saveError = useSession((s) => s.saveError);

  return (
    <footer className={styles.status}>
      <span className={styles.hint}>{t(panning ? "hint.pan" : `hint.${tool}`)}</span>
      {saveError !== null && (
        <span className={styles.error}>{t("status.notSaved", { reason: saveError })}</span>
      )}
      <span className={styles.num}>{t("status.scale", { pixels: Math.round(scale * 1000) })}</span>
      <WarningsStatus />
    </footer>
  );
}
