import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { SelectionWarnings } from "../warnings/SelectionWarnings.tsx";
import { IDLE_SECTIONS } from "./idleSections.ts";
import styles from "./Inspector.module.css";
import { SwitchLinksSection } from "../prototypeWiring/parts.tsx";
import { DeviceCircuitSection } from "../prototypeWiring/Variants.tsx";
import { SELECTION_SECTIONS } from "./selectionSections.ts";

/**
 * The right-hand panel. With nothing selected it shows the sections in `IDLE_SECTIONS` (the
 * active tool and the Level); with a selection, the first of `SELECTION_SECTIONS` that matches it.
 */
export function Inspector() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const selection = useSession((s) => s.selection);
  if (plan === null || !plan.levels.some((l) => l.id === levelId))
    return <aside className={styles.inspector} aria-label={t("inspector.label")} />;
  const section = SELECTION_SECTIONS.find((s) => s.matches(selection, plan));

  return (
    <aside className={styles.inspector} aria-label={t("inspector.label")}>
      <SelectionWarnings />
      <SwitchLinksSection />
      <DeviceCircuitSection />
      {section !== undefined ? (
        <section.Component />
      ) : selection.length > 0 ? (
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
        IDLE_SECTIONS.filter((s) => s.modes === undefined || s.modes.includes(mode)).map(
          ({ id, Component }) => <Component key={id} />,
        )
      )}
    </aside>
  );
}
