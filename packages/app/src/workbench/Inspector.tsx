import { InspectorPanel, Muted } from "@/components/inspector";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { SelectionWarnings } from "../warnings/SelectionWarnings.tsx";
import { IDLE_SECTIONS } from "./idleSections.ts";
import { SELECTION_SECTIONS } from "./selectionSections.ts";
import { DeviceCircuitSection } from "../prototypeWiring/shell.tsx"; // PROTOTYPE (prototype/circuit-list-shadcn)

const ASIDE = "[grid-area:insp] min-h-0 overflow-y-auto border-l bg-background max-[60rem]:border-l-0";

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
    return <aside className={ASIDE} aria-label={t("inspector.label")} />;
  const section = SELECTION_SECTIONS.find((s) => s.matches(selection, plan));

  return (
    <aside className={ASIDE} aria-label={t("inspector.label")}>
      <SelectionWarnings />
      <DeviceCircuitSection /> {/* PROTOTYPE (prototype/circuit-list-shadcn) */}
      {section !== undefined ? (
        <section.Component />
      ) : selection.length > 0 ? (
        <InspectorPanel>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {selection.map((item) => (
              <li key={`${item.kind}:${item.id}`}>
                {item.kind} <Muted>{item.id}</Muted>
              </li>
            ))}
          </ul>
        </InspectorPanel>
      ) : (
        IDLE_SECTIONS.filter((s) => s.modes === undefined || s.modes.includes(mode)).map(
          ({ id, Component }) => <Component key={id} />,
        )
      )}
    </aside>
  );
}
