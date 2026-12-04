/*
 * PROTOTYPE (throwaway, branch prototype/circuit-list-shadcn): the app as main tabs,
 * Plan | Circuits | Circuit diagram | 3D (open with ?house=sample; &tab=circuits or &tab=diagram opens there).
 *   Plan             the 2D editor only: draw, place devices, Place junction box, the focused Circuit drawn
 *                    on the plan. The inspector shows a device's Circuit with "Open in Circuits".
 *   Circuits         a card per Circuit (pages.tsx), New / Edit dialog (CircuitDialog.tsx).
 *   Circuit diagram  the board's tree (pages.tsx).
 *   3D               the 3D view full width with its camera controls.
 */
import { useEffect } from "react";
import { InspectorPanel, Muted } from "@/components/inspector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Inspector } from "../workbench/Inspector.tsx";
import { Stage } from "../workbench/Stage.tsx";
import { ToolRail } from "../workbench/ToolRail.tsx";
import { sessionStore } from "../session/store.ts";
import { useView3d, view3dStore } from "../view3d/view3dStore.ts";
import { FrameButton, PresetButtons } from "../view3d/controls.tsx";
import { PinTag, Tip, useSelectedDeviceId } from "./parts.tsx";
import { AddSwitchToast } from "./AddSwitchUi.tsx";
import { RoutesTab, VariantSwitcher } from "./RoutePanels.tsx";
import { DragSwitcher, EditRoutesBanner, PinToast } from "./PinsUi.tsx";
import { CircuitsDrawer, InspectorDrawer, LayoutToggle, TopSummary } from "./RoutesPlan.tsx";
import { CircuitsCardsPage, DiagramPage, DragHint } from "./pages.tsx";
import { actions, useTopology, useWiring, wiringStore, type MainTab } from "./wiringStore.ts";

/* ---------- main tabs ---------- */

export function setTab(tab: MainTab) {
  // #162 round 3: no 3D tab; ?tab=3d opens the Plan tab with only the 3D pane.
  if (tab === "3d") {
    view3dStore.getState().showOnly("3d");
    tab = "plan";
  }
  wiringStore.getState().set({ tab, picking: null, placingBox: null });
  const url = new URL(location.href);
  url.searchParams.set("tab", tab);
  history.replaceState(history.state, "", url);
}

/** Keep the 2D / 3D panels to one per tab; arming a 2D tool from anywhere goes to Plan. */
function useTabSync() {
  useEffect(() => {
    setTab(wiringStore.getState().tab);
    const offTool = sessionStore.subscribe((st, prev) => {
      if (
        st.tool !== prev.tool &&
        st.tool !== "select" &&
        st.tool !== "pan" &&
        wiringStore.getState().tab !== "plan"
      )
        setTab("plan");
    });
    return () => {
      offTool();
    };
  }, []);
}

const TABS: [MainTab, string][] = [
  ["plan", "Plan"],
  ["circuits", "Circuits"],
  ["diagram", "Circuit diagram"],
];

/** The top bar's main tabs (in place of the 2D / 3D panel toggles). */
export function MainTabs() {
  const tab = useWiring((st) => st.tab);
  const t = useTopology();
  const warnings = t?.warnings.length ?? 0;
  return (
    <>
      <Tabs value={tab} onValueChange={(v) => setTab(v as MainTab)} className="mx-2">
        <TabsList aria-label="Views">
          {TABS.map(([key, label]) => (
            <TabsTrigger key={key} value={key} className="px-3">
              {label}
              {key === "circuits" && warnings > 0 && (
                <Tip text={`${warnings} wiring warnings`}>
                  <Badge variant="warning" className="h-4 min-w-4 px-1">
                    {warnings}
                  </Badge>
                </Tip>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {tab === "plan" && <LayoutToggle />}
      {tab === "plan" && <TopSummary />}
      <AddSwitchToast />
    </>
  );
}

/** Everything between the top bar and the status bar, by tab. */
export function TabBody() {
  const tab = useWiring((st) => st.tab);
  useTabSync();
  useRefitOnTab(tab);
  if (tab === "circuits" || tab === "diagram")
    return (
      <div className="col-[1/-1] row-[2] min-h-0 min-w-0 overflow-hidden animate-in fade-in-0 duration-200">
        {tab === "circuits" ? <CircuitsCardsPage /> : <DiagramPage />}
        <DragHint />
      </div>
    );
  if (tab === "3d")
    return (
      <>
        <RoutesTab
          stage={<Stage />}
          controls={
            <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-lg border bg-background/90 p-1 shadow-sm backdrop-blur">
              <PresetButtons />
              <FrameButton />
            </div>
          }
        />
        <VariantSwitcher />
      </>
    );
  return (
    <>
      <ToolRail />
      <div className="relative col-[2/4] row-[2] grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]">
        <div className="relative grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] [grid-template-areas:'stage']">
          <Stage />
          <InspectorDrawer />
        </div>
        <div className="h-12" aria-hidden="true" />
        <CircuitsDrawer />
        <DragSwitcher />
        <EditRoutesBanner />
        <PinToast />
      </div>
    </>
  );
}

function useRefitOnTab(tab: MainTab) {
  const show2d = useView3d((v) => v.show2d);
  useEffect(() => {
    if (tab !== "plan") return;
    const ids = [100, 500].map((ms) => setTimeout(() => sessionStore.getState().fit(), ms));
    return () => ids.forEach(clearTimeout);
  }, [tab, show2d]);
}

/** Plan tab: a stand-in for a Box tool in the rail. */
export function PlaceBoxButton() {
  const tab = useWiring((st) => st.tab);
  const placing = useWiring((st) => st.placingBox);
  if (tab !== "plan") return null;
  return (
    <Button
      variant={placing !== null ? "default" : "outline"}
      className="absolute top-3 right-3 z-10 bg-background shadow-sm aria-pressed:bg-primary"
      aria-pressed={placing !== null}
      onClick={() => wiringStore.getState().set({ placingBox: placing === null ? 2.5 : null })}
    >
      Place junction box
    </Button>
  );
}

/* ---------- inspector add-on: the selected device's Circuit ---------- */

export function DeviceCircuitSection() {
  const t = useTopology();
  const id = useSelectedDeviceId();
  const dev = id === null ? undefined : t?.devices.get(id);
  if (t === null || dev === undefined || dev.kind === "board") return null;
  const c = t.circuits.find((x) => x.id === dev.circuitId);
  const options = t.circuits.filter((x) =>
    dev.kind === "socket" ? x.kind === "sockets" : dev.kind === "light" ? x.kind === "lights" : false,
  );
  return (
    <InspectorPanel
      title="Circuit"
      aria-label="Circuit"
      action={
        dev.pinned ? (
          <PinTag title="Moved to this circuit by you" onUnpin={() => actions.unassign(dev.id)} />
        ) : undefined
      }
    >
      {options.length > 1 ? (
        <NativeSelect
          className="w-full"
          value={dev.circuitId ?? ""}
          onChange={(e) => actions.assign(dev.id, e.target.value)}
        >
          {options.map((o) => (
            <NativeSelectOption key={o.id} value={o.id}>
              {o.label} {o.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <span className="flex items-center gap-2">
          {c === undefined ? (
            <Muted>Not on a circuit</Muted>
          ) : (
            <>
              <Badge variant="outline">{c.label}</Badge> {c.name}
            </>
          )}
        </span>
      )}
      <Button
        variant="outline"
        className="self-start"
        onClick={() => {
          wiringStore.getState().set({ focus: c?.id ?? null });
          setTab("circuits");
        }}
      >
        Open in Circuits
      </Button>
    </InspectorPanel>
  );
}
