import { t } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import styles from "../Inspector.module.css";

/** The selected Wall face: its length and the Walls it is in (read-only for now). */
export function FaceSection() {
  const plan = useSession((s) => s.plan);
  const id = useSession((s) => s.selection[0]?.id);
  const face = plan?.wallFaces.find((f) => f.id === id);
  if (plan === null || face === undefined) return null;
  const unit = plan.preferences.lengthUnit;
  const length = Math.round(Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y));
  const walls = plan.walls.filter((w) => w.faceIds.includes(face.id));

  return (
    <section className={styles.panel} aria-labelledby="face-section-title">
      <div className={styles.head}>
        <h2 id="face-section-title">{t("selection.face")}</h2>
        <span className={styles.muted}>{face.id}</span>
      </div>
      <dl className={styles.fields}>
        <dt>{t("selection.length")}</dt>
        <dd>{formatLength(length, unit)}</dd>
        <dt>{t("selection.walls")}</dt>
        <dd>
          <ul className={styles.list}>
            {walls.map((w) => (
              <li key={w.id}>
                {w.faceIds.length === 2
                  ? t("selection.wallOf", { thickness: formatLength(w.thicknessMm, unit) })
                  : t("selection.unpaired", {
                      length: formatLength(w.spans[0].toMm - w.spans[0].fromMm, unit),
                    })}
              </li>
            ))}
          </ul>
        </dd>
      </dl>
    </section>
  );
}
