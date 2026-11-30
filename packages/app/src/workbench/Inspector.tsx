import { currentPlatform, displayKeys, BINDINGS } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { formatLength } from "../units/length.ts";
import { SelectionWarnings } from "../warnings/SelectionWarnings.tsx";
import styles from "./Inspector.module.css";

/**
 * The right-hand panel. With nothing selected: the active tool and the Level. Selection fields
 * come with the tickets that make objects editable.
 */
export function Inspector() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const tool = useSession((s) => s.tool);
  const selection = useSession((s) => s.selection);

  const level = plan?.levels.find((l) => l.id === levelId);
  if (plan === null || level === undefined)
    return <aside className={styles.inspector} aria-label={t("inspector.label")} />;
  const unit = plan.preferences.lengthUnit;
  const binding = BINDINGS.find((b) => b.tool === tool && b.modes.includes(mode));

  return (
    <aside className={styles.inspector} aria-label={t("inspector.label")}>
      <SelectionWarnings />
      {selection.length > 0 ? (
        <section className={styles.panel}>
          <ul className={styles.list}>
            {selection.map((item) => (
              <li key={`${item.kind}:${item.id}`}>
                {item.kind} <span className={styles.muted}>{item.id}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <section className={styles.panel} aria-label={t(`tool.${tool}`)}>
            <div className={styles.head}>
              <h2>{t(`tool.${tool}`)}</h2>
              <span className={styles.muted}>
                {t("inspector.tool")}
                {binding !== undefined && (
                  <>
                    {" "}
                    <kbd>{displayKeys(binding, currentPlatform())}</kbd>
                  </>
                )}
              </span>
            </div>
            <p className={styles.muted}>{t(`hint.${tool}`)}</p>
          </section>
          <section className={styles.panel} aria-label={t("inspector.level")}>
            <div className={styles.head}>
              <h2>{level.name}</h2>
              <span className={styles.muted}>{t("inspector.level")}</span>
            </div>
            <dl className={styles.fields}>
              <dt>{t("inspector.elevation")}</dt>
              <dd>{formatLength(level.elevationMm, unit)}</dd>
              <dt>{t("inspector.ceilingHeight")}</dt>
              <dd>{formatLength(level.ceilingHeightMm, unit)}</dd>
            </dl>
          </section>
        </>
      )}
    </aside>
  );
}
