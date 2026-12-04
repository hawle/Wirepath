// PROTOTYPE (throwaway, #162) round 3: one plan. The 3D tab is gone; the Plan tab's own 2D editor
// gets a Routes layer, with the compact Circuit legend on top, and Plan | Both | 3D (the panels'
// split, drag the divider) puts the 3D view beside it. Clicking a run lists its cables in the
// Inspector.
import { useEffect, useState } from "react";
import { ArrowUp01Icon, Cancel01Icon, Home01Icon, Route01Icon, Target02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InspectorPanel, Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Drawer as VaulDrawer, DrawerContent as VaulContent, DrawerTitle as VaulTitle } from "@/components/ui/drawer-radix";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { sessionStore, useSession } from "../session/store.ts";
import { useView3d, view3dStore } from "../view3d/view3dStore.ts";
import { LevelsUpTo } from "../view3d/controls.tsx";
import { Inspector } from "../workbench/Inspector.tsx";
import { CodeChip, Tip } from "./parts.tsx";
import { circuitColour, type CableRun, type RouteResult } from "./routes.ts";
import { litCables, pickedThing, routesStore, supplyPath, useRoutes, useRoutesUi } from "./routesStore.ts";
import type { Topology } from "./topology.ts";
import { useTopology } from "./wiringStore.ts";
import { moveDrag, startRunDrag } from "./drag.ts";
import { pinsStore, usePins } from "./pins.ts";
import { clientToPlan, follow, useRepick } from "./Pins2D.tsx";
import { CablePinActions, CablePinBadge, EditRoutesToggle, PinsInspector } from "./PinsUi.tsx";

const set = (p: Parameters<ReturnType<typeof routesStore.getState>["set"]>[0]) => routesStore.getState().set(p);

function Swatch({ colour, className }: { colour: string; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ background: colour }} />;
}

/* ---------- the toolbar above the Plan tab's stage ---------- */

const GROUPS: { title: string; kinds: string[] }[] = [
  { title: "Lights", kinds: ["lights"] },
  { title: "Sockets", kinds: ["sockets"] },
  { title: "Appliances", kinds: ["dedicated", "direct"] },
];

/** ?many=1 pads the legend to a two-floor house's ~20 Circuits (demo entries, no cables). */
function legendCircuits(t: Topology) {
  const real = t.circuits.map((c) => ({ id: c.id, label: c.label, name: c.name, kind: c.kind as string, demo: false }));
  if (new URLSearchParams(location.search).get("many") === null) return real;
  return [
    ...real,
    ...["L2", "L3", "L4", "L5"].map((l, i) => ({ id: `demo-${l}`, label: l, name: `Lighting, upper floor ${i + 1}`, kind: "lights", demo: true })),
    ...["S4", "S5", "S6", "S7", "S8"].map((l, i) => ({ id: `demo-${l}`, label: l, name: `Sockets, upper floor ${i + 1}`, kind: "sockets", demo: true })),
    ...["D5", "D6", "D7", "D8"].map((l, i) => ({ id: `demo-${l}`, label: l, name: ["Heat pump", "Dryer", "EV charger", "Sauna"][i]!, kind: "dedicated", demo: true })),
  ];
}

/** Plan | Both | 3D, in the top bar beside the main tabs. */
export function LayoutToggle() {
  const show2d = useView3d((v) => v.show2d);
  const show3d = useView3d((v) => v.show3d);
  const layout = show2d && show3d ? "both" : show3d ? "3d" : "plan";
  return (
      <ToggleGroup
        value={[layout]}
        onValueChange={(v: string[]) => {
          const next = v[0];
          if (next === undefined) return;
          const s = view3dStore.getState();
          if (next === "plan") s.showOnly("2d");
          else if (next === "3d") s.showOnly("3d");
          else view3dStore.setState({ show2d: true, show3d: true });
        }}
        variant="outline"
        size="sm"
        className="mx-2 shrink-0"
        aria-label="Plan or 3D"
      >
        <ToggleGroupItem value="plan">Plan</ToggleGroupItem>
        <ToggleGroupItem value="both">Both</ToggleGroupItem>
        <ToggleGroupItem value="3d">3D</ToggleGroupItem>
      </ToggleGroup>
  );
}

let roofDefaulted = false;

/** Peek (closed) and open heights of the Circuits drawer. */
// Measured from the drawer's host, which ends above the status bar.
const PEEK = "48px";
const OPEN = "340px";

/**
 * Round 7: the bottom bar and the Circuit legend are one piece, a shadcn (Radix / vaul) Drawer that
 * is always there. Closed, it peeks: the two toggles (Routes, Inspector) and one line saying which
 * Circuits are shown. Drag it, or click the line, and the same piece slides up to the full legend.
 */
export function CircuitsDrawer() {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  usePathSync();
  const t = useTopology();
  const r = useRoutes();
  useRepick(r);
  const on = useRoutesUi((s) => s.routesOn);
  const open = useRoutesUi((s) => s.legendOpen);
  const hidden = useRoutesUi((s) => s.hidden);
  useEffect(() => {
    // Once per session: the plan opens with the roof off so the attic routes show. Afterwards Roof
    // and Routes are independent.
    if (!roofDefaulted) view3dStore.getState().setRoof(false);
    roofDefaulted = true;
  }, []);
  const list = t === null ? [] : legendCircuits(t);
  const shown = list.filter((c) => !hidden.includes(c.id));
  const hiddenList = list.filter((c) => hidden.includes(c.id));
  const toggle = (id: string) => set({ hidden: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] });
  const canOpen = on && t !== null && r !== null;
  return (
    <>
    <div ref={setHost} className="pointer-events-none fixed inset-x-0 top-0 bottom-(--status-h) z-30 overflow-hidden [contain:paint]" />
    {host !== null && (
    <VaulDrawer
      open
      container={host}
      modal={false}
      dismissible={false}
      noBodyStyles
      snapPoints={[PEEK, OPEN]}
      activeSnapPoint={open && canOpen ? OPEN : PEEK}
      setActiveSnapPoint={(p) => set({ legendOpen: p === OPEN && canOpen })}
    >
      <VaulContent
        overlay={false}
        className="z-30 mt-0! h-full! max-h-none! rounded-t-xl shadow-[0_-6px_20px_rgb(0_0_0/0.08)] [&>div:first-child]:mt-1.5 [&>div:first-child]:h-1 [&>div:first-child]:w-10"
        aria-describedby={undefined}
      >
        <VaulTitle className="sr-only">Routes and Circuits</VaulTitle>
        <div className="flex h-[38px] shrink-0 items-center gap-2 px-3">
          <Toggle
            variant="outline"
            pressed={on}
            onPressedChange={(v) => {
              set({ routesOn: v, picked: null, cable: null, legendOpen: v && open });
            }}
          >
            <HugeiconsIcon icon={Route01Icon} />
            Routes
          </Toggle>
          <RoofToggle />
          <IsolateToggle />
          <EditRoutesToggle />
          <LevelsUpTo />
          <Separator orientation="vertical" className="mx-1 h-5" />
          {canOpen ? (
            <button
              className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-xs hover:bg-muted"
              aria-expanded={open}
              onClick={() => set({ legendOpen: !open })}
            >
              <span className="font-medium">Circuits</span>
              <span className="flex -space-x-0.5">
                {shown.slice(0, 8).map((c) => (
                  <Swatch key={c.id} colour={c.demo ? "#94a3b8" : circuitColour(t, c.id)} className="ring-1 ring-background" />
                ))}
              </span>
              <span className="truncate text-muted-foreground">
                {hiddenList.length === 0 ? `all ${list.length} shown` : `${shown.length} of ${list.length} shown`}
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-1 text-muted-foreground">
                {open ? "Hide" : "Show"} legend
                <HugeiconsIcon icon={ArrowUp01Icon} className={cn("size-3.5 transition-transform", open && "rotate-180")} />
              </span>
            </button>
          ) : (
            <Muted className="text-xs">Routes are hidden. Turn on Routes to see cables and Circuits.</Muted>
          )}
        </div>
        {canOpen && (
          <div className="flex min-h-0 flex-1 flex-col border-t">
            <div className="flex items-center gap-2 px-3 py-1.5">
              <Muted className="text-xs">Click to hide or show · double-click to show only one</Muted>
              <div className="flex-1" />
              <Button variant="ghost" size="xs" onClick={() => set({ hidden: hidden.length === 0 ? list.map((c) => c.id) : [] })}>
                {hidden.length === 0 ? "Hide all" : "Show all"}
              </Button>
            </div>
            <div className="grid max-h-[300px] grid-cols-3 gap-x-4 overflow-y-auto px-2 pb-2" data-vaul-no-drag="">
              {GROUPS.map((g) => {
                const cs = list.filter((c) => g.kinds.includes(c.kind));
                return (
                  <div key={g.title} className="flex min-w-0 flex-col">
                    <h3 className="px-1.5 pb-1 text-xs font-medium text-muted-foreground">{g.title}</h3>
                    <ul className="m-0 flex list-none flex-col p-0">
                      {cs.map((c) => {
                        const off = hidden.includes(c.id);
                        const n = r!.cables.filter((x) => x.circuitId === c.id).length;
                        return (
                          <li key={c.id}>
                            <button
                              aria-pressed={!off}
                              className={cn("flex h-6 w-full items-center gap-2 rounded px-1.5 text-left text-xs hover:bg-muted", off && "text-muted-foreground")}
                              onMouseEnter={() => set({ hoverCircuit: c.id })}
                              onMouseLeave={() => set({ hoverCircuit: null })}
                              onClick={() => toggle(c.id)}
                              onDoubleClick={() => set({ hidden: list.map((x) => x.id).filter((x) => x !== c.id) })}
                            >
                              <Swatch colour={c.demo ? "#94a3b8" : circuitColour(t!, c.id)} className={cn(off && "opacity-25")} />
                              <span className={cn("w-6 font-semibold tabular-nums", off && "line-through")}>{c.label}</span>
                              <span className="min-w-0 flex-1 truncate">{c.name}</span>
                              <span className="text-muted-foreground tabular-nums">{n}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </VaulContent>
    </VaulDrawer>
    )}
    </>
  );
}

function RoofToggle() {
  const roof = useView3d((v) => v.roof);
  return (
    <Tip text="Show the roof in 3D. Most routes run in the attic, under it.">
      <Toggle variant="outline" pressed={roof} onPressedChange={(v) => view3dStore.getState().setRoof(v)}>
        <HugeiconsIcon icon={Home01Icon} />
        Roof
      </Toggle>
    </Tip>
  );
}

/** The room to isolate: the selected room, or the room of the selected device. */
function useIsolateTarget(): { id: string; name: string } | null {
  const plan = useSession((s) => s.plan);
  const sel = useSession((s) => s.selection);
  if (plan === null || sel.length !== 1) return null;
  const item = sel[0]!;
  const spaceId =
    item.kind === "space" ? item.id : item.kind === "device" ? plan.devices.find((d) => d.id === item.id)?.spaceId : undefined;
  const sp = plan.spaces.find((x) => x.id === spaceId && x.kind !== "outdoor");
  return sp === undefined ? null : { id: sp.id, name: sp.name };
}

function IsolateToggle() {
  const plan = useSession((s) => s.plan);
  const sel = useSession((s) => s.selection);
  const isolate = useRoutesUi((s) => s.isolate);
  const pathDevice = useRoutesUi((s) => s.pathDevice);
  const mode = useRoutesUi((s) => s.isolateMode);
  const routesOn = useRoutesUi((s) => s.routesOn);
  const t = useTopology();
  const target = useIsolateTarget();
  const selDevice = sel.length === 1 && sel[0]!.kind === "device" ? t?.devices.get(sel[0]!.id) : undefined;
  const onCircuit = selDevice !== undefined && selDevice.circuitId !== null && selDevice.kind !== "board";
  const room = isolate === null ? null : plan?.spaces.find((x) => x.id === isolate);
  const pathDev = pathDevice === null ? undefined : t?.devices.get(pathDevice);
  const active = room != null || pathDev !== undefined;
  const usePath = onCircuit && mode === "path";
  const devName = (d: { name: string; roomName: string }) => `${d.name} · ${d.roomName}`;
  const label = pathDev !== undefined
    ? `Isolated: supply of ${devName(pathDev)}`
    : room != null
      ? `Isolated: ${room.name}`
      : usePath
        ? `Isolate supply of ${devName(selDevice!)}`
        : target !== null
          ? `Isolate ${target.name}`
          : "Isolate";
  const tip = active
    ? "Show the whole plan again"
    : usePath
      ? routesOn
        ? "Show only the cables this device needs: from the board through its boxes (and its switch), the rest fades"
        : "Turn on Routes to isolate a supply path"
      : target !== null
        ? `Show only ${target.name} in 2D and 3D; the rest fades`
        : "Select a room or a device to isolate it";
  const start = () => {
    if (usePath) set({ pathDevice: selDevice!.id, isolate: null, picked: null, cable: null });
    else if (target !== null) {
      set({ isolate: target.id, pathDevice: null });
      view3dStore.getState().frame();
    }
  };
  return (
    <ButtonGroup>
      <Tip text={tip}>
        <span>
          <Toggle
            variant="outline"
            pressed={active}
            disabled={!active && (target === null || (usePath && !routesOn))}
            onPressedChange={(v) => (v ? start() : set({ isolate: null, pathDevice: null, pathIds: null }))}
            className={cn(onCircuit && !active && "rounded-r-none")}
          >
            <HugeiconsIcon icon={Target02Icon} />
            {label}
          </Toggle>
        </span>
      </Tip>
      {onCircuit && !active && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="icon" className="-ml-px h-7 w-6 rounded-l-none" aria-label="What to isolate" />}>
            <HugeiconsIcon icon={ArrowUp01Icon} />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-64">
            <DropdownMenuRadioGroup value={mode} onValueChange={(v) => set({ isolateMode: v as "path" | "room" })}>
              <DropdownMenuRadioItem value="path" closeOnClick>
                Supply path <span className="text-muted-foreground">board → {selDevice!.name}</span>
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="room" closeOnClick>
                Room <span className="text-muted-foreground">{selDevice!.roomName}</span>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </ButtonGroup>
  );
}

/** Keeps the isolated supply path's cables up to date as the plan or the routes change. */
function usePathSync() {
  const r = useRoutes();
  const t = useTopology();
  const pathDevice = useRoutesUi((s) => s.pathDevice);
  useEffect(() => {
    set({ pathIds: pathDevice === null || r === null || t === null ? null : supplyPath(r, t, pathDevice) });
  }, [r, t, pathDevice]);
}

/** Round 8: the isolated room in 2D; everything else faded under a veil. */
export function IsolateMask2D() {
  const plan = useSession((s) => s.plan);
  const isolate = useRoutesUi((s) => s.isolate);
  const sp = plan?.spaces.find((x) => x.id === isolate);
  if (sp === undefined || sp.kind === "outdoor") return null;
  const ring = sp.polygon.outline;
  const d = `M-1e7 -1e7H1e7V1e7H-1e7Z M${ring.map((p) => `${p.x} ${p.y}`).join("L")}Z`;
  return <path d={d} fillRule="evenodd" className="pointer-events-none fill-background/75" />;
}

/** The Route summary, in the top bar while Routes is on. */
export function TopSummary() {
  const r = useRoutes();
  const on = useRoutesUi((s) => s.routesOn);
  if (!on || r === null) return null;
  return <Summary r={r} />;
}

/** The Inspector: a shadcn Drawer that slides in from the right edge; opens on a selection, a picked run or a drawing tool. */
export function InspectorDrawer() {
  const open = useRoutesUi((s) => s.inspOpen);
  const selection = useSession((s) => s.selection);
  const picked = useRoutesUi((s) => s.picked);
  const tool = useSession((s) => s.tool);
  useEffect(() => {
    if (selection.length > 0 || picked !== null) set({ inspOpen: true });
  }, [selection, picked]);
  // Arming a drawing tool opens it too: the tool's options (Device types, Opening types) live there.
  useEffect(() => {
    if (tool !== "select" && tool !== "pan") set({ inspOpen: true });
  }, [tool]);
  return (
    <Drawer open={open} onOpenChange={(o) => set({ inspOpen: o })} modal={false} disablePointerDismissal swipeDirection="right" showSwipeHandle>
      <DrawerContent className="top-(--bar-h)! bottom-[calc(var(--status-h)+48px)]! w-80! shadow-lg">
        <DrawerTitle className="sr-only">Inspector</DrawerTitle>
        <div className="relative flex min-h-0 flex-1 flex-col [&>aside]:flex-1 [&>aside]:border-l-0 [&>aside]:bg-transparent [&>aside>section:first-of-type>div:first-child]:pr-7">
          <DrawerClose render={<Button variant="ghost" size="icon-xs" aria-label="Close the Inspector" className="absolute top-2 right-2 z-10" />}>
            <HugeiconsIcon icon={Cancel01Icon} />
          </DrawerClose>
          <PlanInspector />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function Summary({ r }: { r: RouteResult }) {
  const s = r.summary;
  return (
    <Tip text={`Route summary: ${s.lengthM.toFixed(0)} m cable, ${s.drills} Drill points, ${Math.round(s.trunkShare * 100)}% of attic cable in Trunk areas. 4 m shorter than the previous result.`}>
      <span className="flex h-6 shrink-0 items-center gap-2 rounded-md bg-muted/60 px-2 text-xs whitespace-nowrap tabular-nums">
        <span>{s.lengthM.toFixed(0)} m</span>
        <span className="text-muted-foreground">·</span>
        <span>{s.drills} drills</span>
        <span className="text-muted-foreground">·</span>
        <span>{Math.round(s.trunkShare * 100)}% trunk</span>
        <span className="text-emerald-700 dark:text-emerald-400">−4 m</span>
      </span>
    </Tip>
  );
}

/* ---------- the Inspector: the picked run's cables, else the normal Inspector ---------- */

const nameOf = (t: Topology, id: string) => {
  const b = t.boxes.get(id);
  if (b !== undefined) return `Box · ${b.roomName}`;
  const d = t.devices.get(id);
  return d === undefined ? "?" : d.kind === "board" ? "Main board" : `${d.name} · ${d.roomName}`;
};

function CableRow({ c, t, active }: { c: CableRun; t: Topology; active: boolean }) {
  const circuit = t.circuits.find((x) => x.id === c.circuitId);
  return (
    <li>
      <button
        className={cn("flex w-full items-start gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-muted", active && "bg-muted ring-1 ring-ring/40")}
        onMouseEnter={() => set({ hoverCable: c.id })}
        onMouseLeave={() => set({ hoverCable: null })}
        onClick={() => set({ cable: routesStore.getState().cable === c.id ? null : c.id })}
      >
        <Swatch colour={circuitColour(t, c.circuitId)} className="mt-1.5 size-2.5" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5">
            <CodeChip label={circuit?.label ?? "?"} />
            <span className="truncate">{c.label}</span>
            <CablePinBadge c={c} />
            <Muted className="ml-auto text-xs tabular-nums">{(c.lengthMm / 1000).toFixed(1)} m</Muted>
          </span>
          <Muted className="truncate text-xs">
            {nameOf(t, c.from)} → {nameOf(t, c.to)}
          </Muted>
        </span>
      </button>
      {active && <CablePinActions c={c} />}
    </li>
  );
}

export function PlanInspector() {
  const r = useRoutes();
  const t = useTopology();
  const on = useRoutesUi((s) => s.routesOn);
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const pathIds = useRoutesUi((s) => s.pathIds);
  const pathDevice = useRoutesUi((s) => s.pathDevice);
  const selectedPin = usePins((s) => s.selectedPin);
  const thing = r === null || !on ? null : pickedThing(r, picked);
  if (thing === null && pathIds !== null && pathDevice !== null && t !== null && r !== null) {
    const dev = t.devices.get(pathDevice);
    return (
      <>
      <aside className="[grid-area:insp] max-h-[55%] flex-none! overflow-y-auto border-b bg-background">
        <InspectorPanel
          title="Supply path"
          action={
            <Button variant="ghost" size="xs" className="mr-6" onClick={() => set({ pathDevice: null, pathIds: null })}>
              Show all
            </Button>
          }
        >
          <Muted className="-mt-2 text-xs">
            Main board → {dev?.name} · {dev?.roomName} · {pathIds.length} cables ·{" "}
            {(r.cables.filter((c) => pathIds.includes(c.id)).reduce((n, c) => n + c.lengthMm, 0) / 1000).toFixed(1)} m
          </Muted>
          <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
            {pathIds.map((id) => (
              <CableRow key={id} c={r.cables.find((x) => x.id === id)!} t={t} active={cable === id} />
            ))}
          </ol>
        </InspectorPanel>
      </aside>
      <Inspector />
      </>
    );
  }
  if (thing === null && selectedPin !== null && t !== null && r !== null) {
    const ids = r.cables.filter((c) => c.waypoints.some((w) => w.x === selectedPin.x && w.y === selectedPin.y && w.z === selectedPin.z)).map((c) => c.id);
    return (
      <aside className="[grid-area:insp] min-h-0 overflow-y-auto border-l bg-background">
        <InspectorPanel title="Waypoint">
          <PinsInspector boxId={null} />
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {ids.map((id) => (
              <CableRow key={id} c={r.cables.find((x) => x.id === id)!} t={t} active={cable === id} />
            ))}
          </ul>
        </InspectorPanel>
      </aside>
    );
  }
  if (thing === null || t === null || r === null) return <Inspector />;
  return (
    <aside className="[grid-area:insp] min-h-0 overflow-y-auto border-l bg-background">
      <InspectorPanel
        title={thing.title}
        action={
          <Button variant="ghost" size="xs" className="mr-6" onClick={() => set({ picked: null, cable: null })}>
            Back
          </Button>
        }
      >
        <Muted className="-mt-2 text-xs">{thing.detail}</Muted>
        <PinsInspector boxId={picked} />
        <h3 className="text-xs font-medium text-muted-foreground">
          {thing.cableIds.length} {thing.cableIds.length === 1 ? "cable" : "cables"} here
        </h3>
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {thing.cableIds.map((id) => (
            <CableRow key={id} c={r.cables.find((x) => x.id === id)!} t={t} active={cable === id} />
          ))}
        </ul>
      </InspectorPanel>
    </aside>
  );
}

/* ---------- the Routes layer in the 2D editor (plan mm, widths in screen px) ---------- */

export function RoutesLayer2D({ scale }: { scale: number }) {
  const on = useRoutesUi((s) => s.routesOn);
  const r = useRoutes();
  const t = useTopology();
  const hidden = useRoutesUi((s) => s.hidden);
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const hover = useRoutesUi((s) => s.hoverCable);
  const hoverCircuit = useRoutesUi((s) => s.hoverCircuit);
  useRoutesUi((s) => s.pathIds);
  const tool = useSession((s) => s.tool);
  const variant = usePins((s) => s.variant);
  const routing = usePins((s) => s.routing);
  if (!on || r === null || t === null) return null;
  const px = (n: number) => n / scale;
  const lit = litCables(r, picked, cable, hoverCircuit) ?? (hover !== null ? new Set([hover]) : null);
  const visible = new Set(r.cables.filter((c) => !hidden.includes(c.circuitId)).map((c) => c.id));
  const live = tool === "select";
  const pick = (id: string) => (e: React.PointerEvent) => {
    if (!live) return;
    e.stopPropagation();
    sessionStore.getState().clearSelection();
    pinsStore.getState().set({ selectedPin: null });
    set({ picked: id, cable: null });
  };
  const flat = r.stretches.filter((st) => st.a.x !== st.b.x || st.a.y !== st.b.y);
  return (
    <g data-routes-layer="" className={cn(!live && "pointer-events-none")}>
      {r.areas.map((a) => (
        <polygon
          key={a.id}
          points={a.ring.map((p) => `${p.x},${p.y}`).join(" ")}
          className={cn(
            "pointer-events-none [stroke-dasharray:6_4] [stroke-width:1] [vector-effect:non-scaling-stroke]",
            a.kind === "trunk" && "fill-emerald-500/10 stroke-emerald-600/60",
            a.kind === "avoid" && "fill-amber-400/15 stroke-amber-500/70",
            a.kind === "keep-out" && "fill-red-500/25 stroke-red-500/70",
          )}
        />
      ))}
      {flat.flatMap((st) => {
        const ids = st.cableIds.filter((id) => visible.has(id)).sort();
        const horizontal = st.a.y === st.b.y;
        return ids.map((id, i) => {
          const off = px((i - (ids.length - 1) / 2) * 3);
          const c = r.cables.find((x) => x.id === id)!;
          return (
            <line
              key={`${st.key}#${id}`}
              x1={st.a.x + (horizontal ? 0 : off)}
              y1={st.a.y + (horizontal ? off : 0)}
              x2={st.b.x + (horizontal ? 0 : off)}
              y2={st.b.y + (horizontal ? off : 0)}
              stroke={circuitColour(t, c.circuitId)}
              strokeWidth={px(st.kind === "attic" ? 2.2 : 1.6)}
              strokeDasharray={st.kind === "wall-zone" ? `${px(5)} ${px(3)}` : undefined}
              opacity={(lit !== null && !lit.has(id) ? 0.15 : 1) * (routing ? 0.4 : 1)}
              className="pointer-events-none"
            />
          );
        });
      })}
      {picked !== null &&
        flat
          .filter((st) => st.key === picked)
          .map((st) => (
            <line key="picked" x1={st.a.x} y1={st.a.y} x2={st.b.x} y2={st.b.y} className="pointer-events-none stroke-yellow-400/50" strokeWidth={px(12)} strokeLinecap="round" />
          ))}
      {flat
        .filter((st) => st.cableIds.some((id) => visible.has(id)))
        .map((st) => (
          <line
            key={`hit-${st.key}`}
            x1={st.a.x}
            y1={st.a.y}
            x2={st.b.x}
            y2={st.b.y}
            strokeWidth={px(10)}
            className="cursor-pointer stroke-transparent"
            onPointerDown={(e) => {
              pick(st.key)(e);
              // #163 variant B: press and drag a run (Alt: just the cable under the pointer).
              if (!live || !(variant === "B" || (variant === "A" && e.altKey)) || st.a.z !== st.b.z || e.button !== 0) return;
              const g = e.currentTarget.parentNode as SVGGElement;
              const x0 = e.clientX, y0 = e.clientY;
              const only = e.altKey ? routesStore.getState().hoverCable : null;
              const ids = only !== null ? [only] : st.cableIds.filter((id) => visible.has(id));
              const wait = (m: PointerEvent) => {
                if (Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
                stop();
                startRunDrag(r, t, ids, clientToPlan(g, x0, y0), st.a.z);
                if (only !== null) set({ cable: only });
                follow((ev) => clientToPlan(g, ev.clientX, ev.clientY));
                moveDrag(clientToPlan(g, m.clientX, m.clientY));
              };
              const stop = () => {
                window.removeEventListener("pointermove", wait, true);
                window.removeEventListener("pointerup", stop, true);
              };
              window.addEventListener("pointermove", wait, true);
              window.addEventListener("pointerup", stop, true);
            }}
            onPointerEnter={() => set({ hoverCable: st.cableIds.find((id) => visible.has(id)) ?? null })}
            onPointerLeave={() => set({ hoverCable: null })}
          />
        ))}
      {r.drills.map((d) => (
        <circle
          key={d.id}
          cx={d.at.x}
          cy={d.at.y}
          r={px(3.5)}
          className={cn("cursor-pointer fill-background stroke-foreground/70 [stroke-width:1.2] [vector-effect:non-scaling-stroke]", picked === d.id && "fill-yellow-300")}
          onPointerDown={pick(d.id)}
        />
      ))}
      {r.crossings.map((c) => (
        <rect
          key={c.id}
          x={c.at.x - c.lengthMm / 2}
          y={c.at.y - px(6)}
          width={c.lengthMm}
          height={px(12)}
          className={cn("cursor-pointer fill-amber-400/40 stroke-amber-600 [stroke-width:1] [vector-effect:non-scaling-stroke]", picked === c.id && "fill-amber-400/80")}
          onPointerDown={pick(c.id)}
        />
      ))}
    </g>
  );
}

/** Esc or a click on empty plan ends the route pick. */
export function useEndPickOnSelection() {
  const selection = useSession((s) => s.selection);
  if (selection.length > 0 && routesStore.getState().picked !== null) queueMicrotask(() => set({ picked: null, cable: null }));
}
