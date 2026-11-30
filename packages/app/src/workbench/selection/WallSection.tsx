import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import styles from "../Inspector.module.css";

/** The selected Wall (a Wall band): thickness, length, height and its faces (read-only for now). */
export function WallSection() {
  const plan = useSession((s) => s.plan);
  const id = useSession((s) => s.selection[0]?.id);
  const wall = plan?.walls.find((w) => w.id === id);
  if (plan === null || wall === undefined) return null;
  const unit = plan.preferences.lengthUnit;
  const span = wall.spans[0];

  return (
    <section className={styles.panel} aria-labelledby="wall-section-title">
      <div className={styles.head}>
        <h2 id="wall-section-title">{t("selection.wall")}</h2>
      </div>
      <dl className={styles.fields}>
        <dt>{t("selection.thickness")}</dt>
        <dd>{formatLength(wall.thicknessMm, unit)}</dd>
        <dt>{t("selection.length")}</dt>
        <dd>{formatLength(span.toMm - span.fromMm, unit)}</dd>
        <dt>{t("selection.height")}</dt>
        <dd>{formatLength(wall.heightMm, unit)}</dd>
        <dt>{t("selection.faces")}</dt>
        <dd>{wall.faceIds.join(", ")}</dd>
      </dl>
    </section>
  );
}
