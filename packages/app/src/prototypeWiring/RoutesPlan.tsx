// PROTOTYPE (throwaway, #162) round 3: one plan. The 3D tab is gone; the Plan tab's own 2D editor
// gets a Routes layer, with the compact Circuit legend on top, and Plan | Both | 3D (the panels'
// split, drag the divider) puts the 3D view beside it. Clicking a run lists its cables in the
// Inspector.
import { useEffect } from "react";
import { ArrowUp01Icon, Cancel01Icon, SidebarRightIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InspectorPanel, Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { sessionStore, useSession } from "../session/store.ts";
import { useView3d, view3dStore } from "../view3d/view3dStore.ts";
import { Inspector } from "../workbench/Inspector.tsx";
import { CodeChip, Tip } from "./parts.tsx";
import { circuitColour, type CableRun, type RouteResult } from "./routes.ts";
import { litCables, pickedThing, routesStore, useRoutes, useRoutesUi } from "./routesStore.ts";
import type { Topology } from "./topology.ts";
import { useTopology } from "./wiringStore.ts";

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

/** The control strip along the bottom of the Plan tab's stage. */
export function PlanToolbar() {
  useEffect(() => {
    if (routesStore.getState().routesOn) view3dStore.getState().setRoof(false);
  }, []);
  const t = useTopology();
  const r = useRoutes();
  const on = useRoutesUi((s) => s.routesOn);
  const hidden = useRoutesUi((s) => s.hidden);
  const legendOpen = useRoutesUi((s) => s.legendOpen);
  const inspOpen = useRoutesUi((s) => s.inspOpen);
  const list = t === null ? [] : legendCircuits(t);
  const shown = list.filter((c) => !hidden.includes(c.id));
  return (
    <div className="flex h-10 min-w-0 items-center gap-2 border-t bg-background px-3">
      <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
        <Switch
          checked={on}
          onCheckedChange={(v) => {
            set({ routesOn: v, picked: null, cable: null, legendOpen: v && legendOpen });
            view3dStore.getState().setRoof(!v);
          }}
        />
        Routes
      </label>
      {on && t !== null && r !== null && (
        <>
          <Button
            variant={legendOpen ? "secondary" : "outline"}
            size="sm"
            aria-expanded={legendOpen}
            onClick={() => set({ legendOpen: !legendOpen })}
          >
            <span className="flex -space-x-0.5">
              {shown.slice(0, 6).map((c) => (
                <Swatch key={c.id} colour={c.demo ? "#94a3b8" : circuitColour(t, c.id)} className="ring-1 ring-background" />
              ))}
            </span>
            Circuits
            <span className="text-muted-foreground tabular-nums">
              {shown.length === list.length ? `all ${list.length}` : `${shown.length} of ${list.length}`}
            </span>
            <HugeiconsIcon icon={ArrowUp01Icon} className={cn("transition-transform", legendOpen && "rotate-180")} />
          </Button>
          <Summary r={r} />
        </>
      )}
      <div className="flex-1" />
      <Tip text={inspOpen ? "Hide the Inspector" : "Show the Inspector"}>
        <Button
          variant={inspOpen ? "secondary" : "outline"}
          size="icon-sm"
          aria-pressed={inspOpen}
          aria-label="Inspector"
          onClick={() => set({ inspOpen: !inspOpen })}
        >
          <HugeiconsIcon icon={SidebarRightIcon} />
        </Button>
      </Tip>
    </div>
  );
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
          if (next !== "plan" && routesStore.getState().routesOn) s.setRoof(false);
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

/** The Circuit legend: a shadcn Drawer that slides up from the bottom edge; non-modal, so the plan stays live. */
export function LegendDrawer() {
  const t = useTopology();
  const r = useRoutes();
  const on = useRoutesUi((s) => s.routesOn);
  const open = useRoutesUi((s) => s.legendOpen);
  const hidden = useRoutesUi((s) => s.hidden);
  if (!on || t === null || r === null) return null;
  const list = legendCircuits(t);
  const toggle = (id: string) => set({ hidden: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] });
  return (
    <Drawer open={open} onOpenChange={(o) => set({ legendOpen: o })} modal={false} disablePointerDismissal swipeDirection="down" showSwipeHandle>
      <DrawerContent className="bottom-[calc(var(--status-h)+2.5rem)]! shadow-lg">
      <div className="flex items-center gap-2 border-b px-3 pb-1.5">
        <DrawerTitle>Circuits</DrawerTitle>
        <DrawerDescription>Click to hide or show · double-click to show only one</DrawerDescription>
        <div className="flex-1" />
        <Button variant="ghost" size="xs" onClick={() => set({ hidden: hidden.length === 0 ? list.map((c) => c.id) : [] })}>
          {hidden.length === 0 ? "Hide all" : "Show all"}
        </Button>
        <DrawerClose render={<Button variant="ghost" size="icon-xs" aria-label="Close" />}>
          <HugeiconsIcon icon={Cancel01Icon} />
        </DrawerClose>
      </div>
      <div className="grid max-h-[40vh] grid-cols-3 gap-x-4 overflow-y-auto p-2">
        {GROUPS.map((g) => {
          const cs = list.filter((c) => g.kinds.includes(c.kind));
          return (
            <div key={g.title} className="flex min-w-0 flex-col">
              <h3 className="px-1.5 pb-1 text-xs font-medium text-muted-foreground">{g.title}</h3>
              <ul className="m-0 flex list-none flex-col p-0">
                {cs.map((c) => {
                  const off = hidden.includes(c.id);
                  const n = r.cables.filter((x) => x.circuitId === c.id).length;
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
                        <Swatch colour={c.demo ? "#94a3b8" : circuitColour(t, c.id)} className={cn(off && "opacity-25")} />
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
      </DrawerContent>
    </Drawer>
  );
}

/** The Inspector: a shadcn Drawer that slides in from the right edge; opens on a selection or a picked run. */
export function InspectorDrawer() {
  const open = useRoutesUi((s) => s.inspOpen);
  const selection = useSession((s) => s.selection);
  const picked = useRoutesUi((s) => s.picked);
  useEffect(() => {
    if (selection.length > 0 || picked !== null) set({ inspOpen: true });
  }, [selection, picked]);
  return (
    <Drawer open={open} onOpenChange={(o) => set({ inspOpen: o })} modal={false} disablePointerDismissal swipeDirection="right" showSwipeHandle>
      <DrawerContent className="top-(--bar-h)! bottom-[calc(var(--status-h)+2.5rem)]! w-80! shadow-lg">
        <DrawerTitle className="sr-only">Inspector</DrawerTitle>
        <div className="relative flex min-h-0 flex-1 flex-col [&>aside]:flex-1 [&>aside]:border-l-0 [&>aside]:bg-transparent">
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
            <Muted className="ml-auto text-xs tabular-nums">{(c.lengthMm / 1000).toFixed(1)} m</Muted>
          </span>
          <Muted className="truncate text-xs">
            {nameOf(t, c.from)} → {nameOf(t, c.to)}
          </Muted>
        </span>
      </button>
    </li>
  );
}

export function PlanInspector() {
  const r = useRoutes();
  const t = useTopology();
  const on = useRoutesUi((s) => s.routesOn);
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const thing = r === null || !on ? null : pickedThing(r, picked);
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
  const tool = useSession((s) => s.tool);
  if (!on || r === null || t === null) return null;
  const px = (n: number) => n / scale;
  const lit = litCables(r, picked, cable, hoverCircuit) ?? (hover !== null ? new Set([hover]) : null);
  const visible = new Set(r.cables.filter((c) => !hidden.includes(c.circuitId)).map((c) => c.id));
  const live = tool === "select";
  const pick = (id: string) => (e: React.PointerEvent) => {
    if (!live) return;
    e.stopPropagation();
    sessionStore.getState().clearSelection();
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
              opacity={lit !== null && !lit.has(id) ? 0.15 : 1}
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
            onPointerDown={pick(st.key)}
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
