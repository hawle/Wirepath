import { InspectorPanel, Muted } from "@/components/inspector";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { usePlanApartFromRoutes } from "../routing/sameUnlessRoutes.ts";
import { SupplyPathSection } from "../routing/SupplyPathSection.tsx";
import { RoutePickSection } from "../routing/RoutePickSection.tsx";
import { useRouting } from "../routing/routingStore.ts";
import { SelectionWarnings } from "../warnings/SelectionWarnings.tsx";
import { IDLE_SECTIONS } from "./idleSections.ts";
import { SELECTION_SECTIONS } from "./selectionSections.ts";

const ASIDE = "min-h-0 flex-1 overflow-y-auto bg-background";

/**
 * The Inspector's contents (in `InspectorDrawer`). With nothing selected it shows the sections in `IDLE_SECTIONS` (the
 * active tool and the Level); with a selection, the first of `SELECTION_SECTIONS` that matches it.
 */
export function Inspector() {
  const plan = usePlanApartFromRoutes();
  const levelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const selection = useSession((s) => s.selection);
  // A picked run, Drill point, Crossing or box (#186) shows instead of everything else.
  const picking = useRouting((s) => s.picked !== null && s.routesOn);
  if (picking)
    return (
      <aside className={ASIDE} aria-label={t("inspector.label")}>
        <RoutePickSection />
      </aside>
    );
  if (plan === null || !plan.levels.some((l) => l.id === levelId))
    return <aside className={ASIDE} aria-label={t("inspector.label")} />;
  const section = SELECTION_SECTIONS.find((s) => s.matches(selection, plan));

  return (
    <aside className={ASIDE} aria-label={t("inspector.label")}>
      <SupplyPathSection />
      <SelectionWarnings />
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
