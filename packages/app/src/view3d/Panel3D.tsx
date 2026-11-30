import { lazy, Suspense } from "react";
import { t } from "../messages/t.ts";
import { Header3D } from "./controls.tsx";
import styles from "./view3d.module.css";

// three.js is large: it loads with the first 3D panel, not with the app.
const Scene3D = lazy(() => import("./Scene3D.tsx").then((m) => ({ default: m.Scene3D })));

/** The 3D panel: its header and the scene. */
export function Panel3D() {
  return (
    <div className={styles.panel} data-testid="panel-3d">
      <Header3D />
      <div className={styles.scene}>
        <Suspense fallback={<span className={styles.loading}>{t("view3d.loading")}</span>}>
          <Scene3D />
        </Suspense>
      </div>
    </div>
  );
}
