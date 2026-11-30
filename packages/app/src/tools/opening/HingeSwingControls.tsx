import { t } from "../../messages/t.ts";
import styles from "../../workbench/Inspector.module.css";
import controls from "./openingControls.module.css";
import { HINGES, type Hinge, type Swing } from "./state.ts";

/** Hinge (left, right, none) and swing (this face, far face) as two button groups; a type with no hinge has no swing. */
export function HingeSwingControls({
  hinge,
  swing,
  onHinge,
  onSwing,
}: {
  hinge: Hinge;
  swing: Swing;
  onHinge(hinge: Hinge): void;
  onSwing(swing: Swing): void;
}) {
  return (
    <div className={styles.stack}>
      <div className={controls.row} role="group" aria-label={t("opening.hinge")}>
        <span className={styles.muted}>{t("opening.hinge")}</span>
        <span className={controls.seg}>
          {HINGES.map((h) => (
            <button key={h} type="button" aria-pressed={hinge === h} onClick={() => onHinge(h)}>
              {t(`opening.hinge.${h}`)}
            </button>
          ))}
        </span>
      </div>
      <div className={controls.row} role="group" aria-label={t("opening.swing")}>
        <span className={styles.muted}>{t("opening.swing")}</span>
        {hinge === "none" ? (
          <span className={styles.muted}>{t("opening.noSwing")}</span>
        ) : (
          <span className={controls.seg}>
            {(["face", "partner"] as const).map((s) => (
              <button key={s} type="button" aria-pressed={swing === s} onClick={() => onSwing(s)}>
                {t(`opening.swing.${s}`)}
              </button>
            ))}
          </span>
        )}
      </div>
    </div>
  );
}
