import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "../messages/t.ts";
import { Tip } from "../ui/Tip.tsx";
import { layoutOf, useView3d, view3dStore, type Layout } from "../view3d/view3dStore.ts";
import type { MainTab } from "./layoutStore.ts";
import { TOP_BAR_PLAN_ITEMS } from "./topBarItems.ts";
import { layoutStore, useLayout } from "./layoutStore.ts";
import { bomStore } from "../prototypeBom/model.ts";

const TABS: readonly [MainTab, "tabs.plan" | "tabs.circuits" | "tabs.diagram" | "tabs.bom"][] = [
  ["plan", "tabs.plan"],
  ["circuits", "tabs.circuits"],
  // PROTOTYPE (#234): a BOM tab in layouts A and B.
  ["bom", "tabs.bom"],
  // PROTOTYPE (#233): the Circuit diagram is merged into the Circuits page.
];

/** The id of a main tab's trigger, which names its page (`aria-labelledby`). */
export const mainTabId = (tab: MainTab) => `main-tab-${tab}`;

/** Plan | Circuits | Circuit diagram. The Workbench shows the chosen tab's page below the bar. */
export function MainTabsList() {
  const tab = useLayout((s) => s.tab);
  const bomVariant = bomStore((s) => s.variant);
  return (
    <Tabs value={tab} onValueChange={(value) => layoutStore.getState().setTab(value as MainTab)}>
      <TabsList aria-label={t("tabs.label")} className="mx-1 shrink-0">
        {TABS.filter(([value]) => value !== "bom" || bomVariant !== "C").map(([value, label]) => (
          <TabsTrigger key={value} value={value} id={mainTabId(value)} className="px-3">
            {t(label)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

const LAYOUTS: readonly [
  Layout,
  "layout.plan" | "layout.both" | "layout.3d",
  "layout.planTitle" | "layout.bothTitle" | "layout.3dTitle",
][] = [
  ["plan", "layout.plan", "layout.planTitle"],
  ["both", "layout.both", "layout.bothTitle"],
  ["3d", "layout.3d", "layout.3dTitle"],
];

/** Plan | Both | 3D: the 2D plan, the 3D view, or both with the divider between them. */
export function LayoutToggle() {
  const layout = useView3d(layoutOf);
  return (
    <ToggleGroup
      value={[layout]}
      onValueChange={(value: string[]) => {
        const next = value[0] as Layout | undefined;
        if (next !== undefined) view3dStore.getState().setLayout(next);
      }}
      variant="outline"
      spacing={0}
      className="shrink-0"
      aria-label={t("layout.label")}
    >
      {LAYOUTS.map(([value, label, title]) => (
        <Tip key={value} text={t(title)} side="bottom">
          <ToggleGroupItem value={value} className="px-3">
            {t(label)}
          </ToggleGroupItem>
        </Tip>
      ))}
    </ToggleGroup>
  );
}

/**
 * The top bar's middle: the main tabs, then on the Plan tab Plan | Both | 3D and the items of
 * `TOP_BAR_PLAN_ITEMS` (the Route summary and Re-optimize, when they land).
 */
export function TopBarViews() {
  const tab = useLayout((s) => s.tab);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <MainTabsList />
      {tab === "plan" && (
        <>
          <LayoutToggle />
          {TOP_BAR_PLAN_ITEMS.map(({ id, Component }) => (
            <Component key={id} />
          ))}
        </>
      )}
    </div>
  );
}
