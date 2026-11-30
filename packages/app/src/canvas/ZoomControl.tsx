import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { ZOOM_STEP, zoomPercent } from "../view/matrix.ts";
import styles from "./ZoomControl.module.css";

/** Zoom out, the zoom level, zoom in and fit, bottom right of the canvas. */
export function ZoomControl() {
  const view = useSession((s) => s.view);
  const zoomBy = useSession((s) => s.zoomBy);
  const fit = useSession((s) => s.fit);

  return (
    <div className={styles.zoom}>
      <button type="button" aria-label={t("canvas.zoomOut")} onClick={() => zoomBy(1 / ZOOM_STEP)}>
        −
      </button>
      <span className={styles.percent} data-testid="zoom-percent">
        {zoomPercent(view)}%
      </span>
      <button type="button" aria-label={t("canvas.zoomIn")} onClick={() => zoomBy(ZOOM_STEP)}>
        +
      </button>
      <button type="button" aria-label={t("canvas.fit")} title={t("canvas.fit")} onClick={fit}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path
            d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
