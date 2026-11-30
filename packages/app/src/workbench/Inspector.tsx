import { t } from "../messages/t.ts";
import { RoomSection } from "../rooms/RoomSection.tsx";
import { useSession } from "../session/store.ts";
import { AtticAreaSection } from "../attic/AtticAreaSection.tsx";
import { isOpeningSelection, OpeningSection } from "../tools/opening/OpeningSection.tsx";
import { SelectionWarnings } from "../warnings/SelectionWarnings.tsx";
import { IDLE_SECTIONS } from "./idleSections.ts";
import styles from "./Inspector.module.css";

/**
 * The right-hand panel. With nothing selected it shows the sections in `IDLE_SECTIONS` (the
 * active tool and the Level); selection fields come with the tickets that make objects editable.
 */
export function Inspector() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const selection = useSession((s) => s.selection);

  if (plan === null || !plan.levels.some((l) => l.id === levelId))
    return <aside className={styles.inspector} aria-label={t("inspector.label")} />;

  return (
    <aside className={styles.inspector} aria-label={t("inspector.label")}>
      <SelectionWarnings />
      {isOpeningSelection(selection) ? (
        <OpeningSection />
      ) : selection.length === 1 &&
        selection[0]!.kind === "space" &&
        plan.spaces.some((s) => s.id === selection[0]!.id && s.kind === "room") ? (
        <RoomSection spaceId={selection[0]!.id} />
      ) : selection.length === 1 && selection[0]!.kind === "attic-area" ? (
        <AtticAreaSection areaId={selection[0]!.id} />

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
