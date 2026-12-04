// PROTOTYPE (throwaway, #162): the route views around the 3D scene, three variants (?routes=A|B|C).
//   A  Colour by Circuit + legend: every cable in its Circuit colour; a legend on the left filters
//      Circuits; clicking a run lists the cables there in the right-hand panel.
//   B  Bundles, colour on demand: cables drawn grey, thicker where they share; hover shows one
//      cable's whole route in colour; a chip bar filters; clicking opens a popover at the pointer.
//   C  Attic plan beside 3D: a top-down attic plan of the routes (what 2D would show) linked to the
//      3D view; one list under the plan filters and shows the picked cables.
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InspectorPanel, Muted } from "@/components/inspector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { sessionStore, useSession } from "../session/store.ts";
import { circuitColour, type CableRun, type RouteResult } from "./routes.ts";
import { litCables, pickedThing, routesStore, setVariant, useRoutes, useRoutesUi, VARIANTS } from "./routesStore.ts";
import { CodeChip, Tip } from "./parts.tsx";
import { useTopology } from "./wiringStore.ts";
import type { Topology } from "./topology.ts";

const set = (p: Parameters<ReturnType<typeof routesStore.getState>["set"]>[0]) => routesStore.getState().set(p);

function Swatch({ colour, className }: { colour: string; className?: string }) {
  return <span className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} style={{ background: colour }} />;
}

const nameOf = (t: Topology, id: string) => {
  const b = t.boxes.get(id);
  if (b !== undefined) return `Box · ${b.roomName}`;
  const d = t.devices.get(id);
  return d === undefined ? "?" : d.kind === "board" ? "Main board" : `${d.name} · ${d.roomName}`;
};

/* ---------- the 3D tab's body for a variant ---------- */

export function RoutesTab({ stage, controls }: { stage: ReactNode; controls: ReactNode }) {
  const variant = useRoutesUi((s) => s.variant);
  const r = useRoutes();
  const t = useTopology();
  if (r === null || t === null) return null;
  if (variant === "C") return <SplitView r={r} t={t} stage={stage} controls={controls} />;
  return (
    <>
      <div
        className={cn(
          "relative row-[2] grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] [grid-template-areas:'stage']",
          variant === "A" ? "col-[1/3]" : "col-[1/-1]",
        )}
      >
        {stage}
        {controls}
        {variant === "A" && <Legend r={r} t={t} />}
        {variant === "B" && <ChipBar r={r} t={t} />}
        {variant === "B" && <Popover r={r} t={t} />}
        <SummaryStrip r={r} className={variant === "A" ? "absolute right-3 bottom-3" : "absolute bottom-3 left-1/2 -translate-x-1/2"} />
      </div>
      {variant === "A" && <CablesHerePanel r={r} t={t} />}
    </>
  );
}

/* ---------- A: legend + Cables here ---------- */

function Legend({ r, t }: { r: RouteResult; t: Topology }) {
  const hidden = useRoutesUi((s) => s.hidden);
  const showAreas = useRoutesUi((s) => s.showAreas);
  const showDrills = useRoutesUi((s) => s.showDrills);
  return (
    <div className="absolute top-[3.25rem] left-3 z-10 flex w-60 flex-col gap-2 rounded-lg border bg-background/95 p-3 shadow-sm backdrop-blur">
      <LevelPicker />
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Circuits</h2>
        <Button variant="ghost" size="xs" onClick={() => set({ hidden: hidden.length === 0 ? t.circuits.map((c) => c.id) : [] })}>
          {hidden.length === 0 ? "Hide all" : "Show all"}
        </Button>
      </div>
      <ul className="m-0 flex max-h-72 list-none flex-col gap-0.5 overflow-y-auto p-0">
        {t.circuits.map((c) => {
          const n = r.cables.filter((x) => x.circuitId === c.id).length;
          return (
            <li key={c.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted">
                <Checkbox
                  checked={!hidden.includes(c.id)}
                  onCheckedChange={(on) => set({ hidden: on ? hidden.filter((h) => h !== c.id) : [...hidden, c.id] })}
                />
                <Swatch colour={circuitColour(t, c.id)} />
                <CodeChip label={c.label} />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <Muted className="text-xs tabular-nums">{n}</Muted>
              </label>
            </li>
          );
        })}
      </ul>
      <Separator />
      <label className="flex items-center justify-between text-sm">
        Attic areas <Switch checked={showAreas} onCheckedChange={(v) => set({ showAreas: v })} />
      </label>
      <label className="flex items-center justify-between text-sm">
        Drill points <Switch checked={showDrills} onCheckedChange={(v) => set({ showDrills: v })} />
      </label>
    </div>
  );
}

function LevelPicker({ className = "w-full" }: { className?: string }) {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  if (plan === null) return null;
  return (
    <NativeSelect
      className={className}
      value={levelId ?? ""}
      aria-label="Level"
      onChange={(e) => sessionStore.setState({ activeLevelId: e.target.value } as never)}
    >
      {plan.levels.map((l) => (
        <NativeSelectOption key={l.id} value={l.id}>
          Routes on {l.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function CableRow({ c, t, active }: { c: CableRun; t: Topology; active: boolean }) {
  const circuit = t.circuits.find((x) => x.id === c.circuitId);
  return (
    <li>
      <button
        className={cn(
          "flex w-full items-start gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-muted",
          active && "bg-muted ring-1 ring-ring/40",
        )}
        onMouseEnter={() => set({ hoverCable: c.id })}
        onMouseLeave={() => set({ hoverCable: null })}
        onClick={() => set({ cable: routesStore.getState().cable === c.id ? null : c.id })}
      >
        <Swatch colour={circuitColour(t, c.circuitId)} className="mt-1.5" />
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

function CablesHerePanel({ r, t }: { r: RouteResult; t: Topology }) {
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const thing = pickedThing(r, picked);
  return (
    <aside className="[grid-area:insp] min-h-0 overflow-y-auto border-l bg-background">
      {thing === null ? (
        <InspectorPanel title="Routes">
          <Muted>Click a cable run, a Drill point or a Crossing to see the cables there.</Muted>
          <Muted className="text-xs">Each cable is drawn in its Circuit's colour. Hide Circuits in the legend.</Muted>
        </InspectorPanel>
      ) : (
        <InspectorPanel
          title={thing.title}
          action={
            <Button variant="ghost" size="icon-xs" aria-label="Clear" onClick={() => set({ picked: null, cable: null })}>
              <HugeiconsIcon icon={Cancel01Icon} />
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
      )}
    </aside>
  );
}

/* ---------- B: chip bar + popover ---------- */

function ChipBar({ r, t }: { r: RouteResult; t: Topology }) {
  const hidden = useRoutesUi((s) => s.hidden);
  void r;
  const solo = hidden.length === t.circuits.length - 1 ? t.circuits.find((c) => !hidden.includes(c.id))?.id : undefined;
  return (
    <div className="absolute top-[3.25rem] left-1/2 z-10 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg border bg-background/95 p-1 shadow-sm backdrop-blur">
      <LevelPicker />
      <Separator orientation="vertical" className="mx-1 h-5" />
      <Button variant={hidden.length === 0 ? "secondary" : "ghost"} size="xs" onClick={() => set({ hidden: [] })}>
        All
      </Button>
      {t.circuits.map((c) => (
        <Tip key={c.id} text={`${c.label} ${c.name}: click to show only this Circuit`}>
          <Button
            variant={solo === c.id ? "secondary" : "ghost"}
            size="xs"
            className={cn(hidden.includes(c.id) && solo === undefined && "opacity-40")}
            onMouseEnter={() => set({ hoverCable: r.cables.find((x) => x.circuitId === c.id)?.id ?? null })}
            onMouseLeave={() => set({ hoverCable: null })}
            onClick={() => set({ hidden: solo === c.id ? [] : t.circuits.filter((x) => x.id !== c.id).map((x) => x.id) })}
          >
            <Swatch colour={circuitColour(t, c.id)} />
            {c.label}
          </Button>
        </Tip>
      ))}
    </div>
  );
}

function Popover({ r, t }: { r: RouteResult; t: Topology }) {
  const picked = useRoutesUi((s) => s.picked);
  const pos = useRoutesUi((s) => s.popover);
  const cable = useRoutesUi((s) => s.cable);
  const thing = pickedThing(r, picked);
  if (thing === null || pos === null) return null;
  return (
    <div
      className="absolute z-20 w-72 animate-in rounded-lg border bg-popover p-2 text-popover-foreground shadow-md duration-150 fade-in-0 zoom-in-95"
      style={{ left: Math.max(8, pos.x + 12), top: Math.max(8, pos.y - 20) }}
    >
      <div className="flex items-center justify-between px-1.5">
        <span className="text-sm font-medium">
          {thing.title} <Muted className="font-normal">· {thing.detail}</Muted>
        </span>
        <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={() => set({ picked: null, popover: null, cable: null })}>
          <HugeiconsIcon icon={Cancel01Icon} />
        </Button>
      </div>
      <ul className="m-0 mt-1 flex max-h-72 list-none flex-col gap-0.5 overflow-y-auto p-0">
        {thing.cableIds.map((id) => (
          <CableRow key={id} c={r.cables.find((x) => x.id === id)!} t={t} active={cable === id} />
        ))}
      </ul>
    </div>
  );
}

/* ---------- C: attic plan + list ---------- */

function AtticPlan({ r, t }: { r: RouteResult; t: Topology }) {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const hidden = useRoutesUi((s) => s.hidden);
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const hover = useRoutesUi((s) => s.hoverCable);
  if (plan === null) return null;
  const rooms = plan.spaces.filter((s): s is Extract<typeof s, { kind: "room" | "attic" }> => s.levelId === levelId && s.kind !== "outdoor");
  const pts = rooms.flatMap((s) => s.polygon.outline);
  const pad = 500;
  const minX = Math.min(...pts.map((p) => p.x)) - pad,
    minY = Math.min(...pts.map((p) => p.y)) - pad;
  const w = Math.max(...pts.map((p) => p.x)) + pad - minX,
    h = Math.max(...pts.map((p) => p.y)) + pad - minY;
  const hoverCircuit = useRoutesUi((s) => s.hoverCircuit);
  const lit = litCables(r, picked, cable, hoverCircuit);
  const cabs = r.cables.filter((c) => !hidden.includes(c.circuitId));
  // Plan view: only what runs in the attic or the wall zone, offset per cable like the 3D bundles.
  return (
    <div className="relative min-h-0">
      <svg viewBox={`${minX} ${minY} ${w} ${h}`} className="size-full" onClick={() => set({ picked: null, cable: null })}>
        {rooms.map((s) => (
          <polygon key={s.id} points={s.polygon.outline.map((p) => `${p.x},${p.y}`).join(" ")} className="fill-muted/40 stroke-border [stroke-width:30]" />
        ))}
        {r.areas.map((a) => (
          <polygon
            key={a.id}
            points={a.ring.map((p) => `${p.x},${p.y}`).join(" ")}
            className={cn(
              "[stroke-width:20] [stroke-dasharray:80_60]",
              a.kind === "trunk" && "fill-emerald-500/15 stroke-emerald-600/60",
              a.kind === "avoid" && "fill-amber-400/20 stroke-amber-500/70",
              a.kind === "keep-out" && "fill-red-500/30 stroke-red-500/70",
            )}
          />
        ))}
        {r.stretches
          .filter((st) => st.cableIds.some((id) => cabs.some((c) => c.id === id)) && (st.a.x !== st.b.x || st.a.y !== st.b.y))
          .map((st) => (
            <line
              key={`hit-${st.key}`}
              x1={st.a.x}
              y1={st.a.y}
              x2={st.b.x}
              y2={st.b.y}
              className={cn("cursor-pointer stroke-transparent [stroke-width:220]", picked === st.key && "stroke-yellow-400/40")}
              onClick={(e) => {
                e.stopPropagation();
                set({ picked: st.key, cable: null });
              }}
              onMouseEnter={() => set({ hoverCable: st.cableIds[0] ?? null })}
              onMouseLeave={() => set({ hoverCable: null })}
            />
          ))}
        {r.stretches.flatMap((st) => {
          if (st.a.x === st.b.x && st.a.y === st.b.y) return [];
          const ids = [...st.cableIds].filter((id) => cabs.some((c) => c.id === id)).sort();
          const horizontal = st.a.y === st.b.y;
          return ids.map((id, i) => {
            const off = (i - (ids.length - 1) / 2) * 45;
            const c = cabs.find((x) => x.id === id)!;
            const faint = lit !== null ? !lit.has(id) : hover !== null && hover !== id && !st.cableIds.includes(hover) ? false : false;
            return (
              <line
                key={`${st.key}#${id}`}
                x1={st.a.x + (horizontal ? 0 : off)}
                y1={st.a.y + (horizontal ? off : 0)}
                x2={st.b.x + (horizontal ? 0 : off)}
                y2={st.b.y + (horizontal ? off : 0)}
                stroke={circuitColour(t, c.circuitId)}
                strokeWidth={st.kind === "attic" ? 34 : 22}
                strokeDasharray={st.kind === "wall-zone" ? "90 50" : undefined}
                opacity={faint ? 0.15 : 1}
                className="pointer-events-none"
              />
            );
          });
        })}
        {r.drills.map((d) => (
          <circle
            key={d.id}
            cx={d.at.x}
            cy={d.at.y}
            r={70}
            className={cn("cursor-pointer fill-background stroke-foreground/70 [stroke-width:22]", picked === d.id && "fill-yellow-300")}
            onClick={(e) => {
              e.stopPropagation();
              set({ picked: d.id, cable: null });
            }}
          />
        ))}
        {r.crossings.map((c) => (
          <g
            key={c.id}
            className="cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              set({ picked: c.id, cable: null });
            }}
          >
            <rect x={c.at.x - c.lengthMm / 2} y={c.at.y - 160} width={c.lengthMm} height={320} className="fill-amber-400/50 stroke-amber-600 [stroke-width:20]" />
          </g>
        ))}
        {t.board !== null && <rect x={t.board.at.x - 150} y={t.board.at.y - 150} width={300} height={300} className="fill-foreground" />}
      </svg>
      <div className="absolute bottom-2 left-2 flex gap-3 rounded bg-background/90 px-2 py-1 text-[11px] text-muted-foreground">
        <span>━ attic</span>
        <span>┅ wall zone</span>
        <span>○ Drill point</span>
        <span className="text-amber-600">▬ Crossing</span>
      </div>
    </div>
  );
}

function CableList({ r, t, className }: { r: RouteResult; t: Topology; className?: string }) {
  const hidden = useRoutesUi((s) => s.hidden);
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const thing = pickedThing(r, picked);
  return (
    <div className={cn("flex min-h-0 flex-col overflow-y-auto p-3", className)}>
      {thing !== null ? (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">
              {thing.title} <Muted className="font-normal">· {thing.detail}</Muted>
            </h2>
            <Button variant="ghost" size="xs" onClick={() => set({ picked: null, cable: null })}>
              All Circuits
            </Button>
          </div>
          <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
            {thing.cableIds.map((id) => (
              <CableRow key={id} c={r.cables.find((x) => x.id === id)!} t={t} active={cable === id} />
            ))}
          </ul>
        </>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
          {t.circuits.map((c) => (
            <li key={c.id}>
              <Button
                variant="outline"
                size="xs"
                className={cn(hidden.includes(c.id) && "opacity-40")}
                onClick={() => set({ hidden: hidden.includes(c.id) ? hidden.filter((h) => h !== c.id) : [...hidden, c.id] })}
              >
                <Swatch colour={circuitColour(t, c.id)} />
                {c.label} <span className="max-w-28 truncate font-normal text-muted-foreground">{c.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- C round 2: one toolbar on top, plan | 3D split you can resize or collapse ---------- */

function SplitView({ r, t, stage, controls }: { r: RouteResult; t: Topology; stage: ReactNode; controls: ReactNode }) {
  const layout = useRoutesUi((s) => s.layout);
  const split = useRoutesUi((s) => s.split);
  const picked = useRoutesUi((s) => s.picked);
  const body = useRef<HTMLDivElement>(null);
  const drag = (e: PointerEvent) => {
    const box = body.current!.getBoundingClientRect();
    const move = (ev: globalThis.PointerEvent) =>
      set({ split: Math.min(0.8, Math.max(0.2, (ev.clientX - box.left) / box.width)) });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };
  const nudge = (e: ReactKeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -0.05 : e.key === "ArrowRight" ? 0.05 : 0;
    if (d === 0) return;
    e.preventDefault();
    e.stopPropagation();
    set({ split: Math.min(0.8, Math.max(0.2, split + d)) });
  };
  const cols =
    layout === "plan" ? "minmax(0,1fr) 0 0" : layout === "3d" ? "0 0 minmax(0,1fr)" : `minmax(0,${split}fr) 6px minmax(0,${1 - split}fr)`;
  return (
    <div className="col-[1/-1] row-[2] grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)]">
      <RoutesToolbar t={t} r={r} />
      <div ref={body} className="grid min-h-0 min-w-0" style={{ gridTemplateColumns: cols }}>
        <div className={cn("relative col-[1] row-[1] grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] overflow-hidden bg-background", layout === "3d" && "invisible")}>
          <AtticPlan r={r} t={t} />
          {picked !== null && layout !== "3d" && <CableList r={r} t={t} className="max-h-64 border-t" />}
          {layout === "plan" && <SummaryStrip r={r} className="absolute top-2 right-2" />}
        </div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize plan and 3D"
          aria-valuenow={Math.round(split * 100)}
          tabIndex={0}
          onPointerDown={drag}
          onKeyDown={nudge}
          onDoubleClick={() => set({ split: 0.5 })}
          className={cn(
            "group relative col-[2] row-[1] cursor-col-resize border-x bg-muted outline-none hover:bg-primary/20 focus-visible:bg-primary/30",
            layout !== "both" && "hidden",
          )}
        >
          <span className="absolute top-1/2 left-1/2 h-8 w-1 -translate-1/2 rounded-full bg-muted-foreground/40 group-hover:bg-primary" />
        </div>
        <div className={cn("relative col-[3] row-[1] grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden [grid-template-areas:'stage']", layout === "plan" && "invisible")}>
          {stage}
          {controls}
          <SummaryStrip r={r} className="absolute top-[3.25rem] left-3" />
          {picked !== null && layout === "3d" && (
            <div className="absolute top-[3.25rem] right-3 z-10 w-80 rounded-lg border bg-background/95 shadow-sm backdrop-blur">
              <CableList r={r} t={t} className="max-h-96" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const GROUP_ORDER: { key: string; title: string; kinds: string[] }[] = [
  { key: "lights", title: "Lights", kinds: ["lights"] },
  { key: "sockets", title: "Sockets", kinds: ["sockets"] },
  { key: "appl", title: "Appliances", kinds: ["dedicated", "direct"] },
];

/** ?many=1 pads the legend to a two-floor house's ~20 Circuits (demo entries, no cables). */
function legendCircuits(t: Topology) {
  const real = t.circuits.map((c) => ({ id: c.id, label: c.label, name: c.name, kind: c.kind as string, demo: false }));
  if (new URLSearchParams(location.search).get("many") === null) return real;
  const extra = [
    ...["L2", "L3", "L4", "L5"].map((l, i) => ({ id: `demo-${l}`, label: l, name: `Lighting, upper floor ${i + 1}`, kind: "lights", demo: true })),
    ...["S4", "S5", "S6", "S7", "S8"].map((l, i) => ({ id: `demo-${l}`, label: l, name: `Sockets, upper floor ${i + 1}`, kind: "sockets", demo: true })),
    ...["D5", "D6", "D7", "D8"].map((l, i) => ({ id: `demo-${l}`, label: l, name: ["Heat pump", "Dryer", "EV charger", "Sauna"][i]!, kind: "dedicated", demo: true })),
  ];
  return [...real, ...extra];
}

function RoutesToolbar({ t, r }: { t: Topology; r: RouteResult }) {
  const hidden = useRoutesUi((s) => s.hidden);
  const layout = useRoutesUi((s) => s.layout);
  const list = legendCircuits(t);
  const toggle = (id: string) => set({ hidden: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] });
  const only = (id: string) => set({ hidden: list.map((c) => c.id).filter((x) => x !== id) });
  return (
    <div className="flex min-w-0 items-start gap-3 border-b bg-background px-3 py-2">
      <LevelPicker className="w-44 shrink-0" />
      <Button variant="ghost" size="xs" className="shrink-0" onClick={() => set({ hidden: hidden.length === 0 ? list.map((c) => c.id) : [] })}>
        {hidden.length === 0 ? "Hide all" : "Show all"}
      </Button>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        {GROUP_ORDER.map((g) => {
          const cs = list.filter((c) => g.kinds.includes(c.kind));
          if (cs.length === 0) return null;
          return (
            <div key={g.key} className="flex flex-wrap items-center gap-0.5 rounded-md bg-muted/40 py-0.5 pr-0.5 pl-1.5">
              <span className="mr-1 text-xs text-muted-foreground">{g.title}</span>
              {cs.map((c) => {
                const off = hidden.includes(c.id);
                const n = r.cables.filter((x) => x.circuitId === c.id).length;
                return (
                  <Tip key={c.id} text={`${c.label} ${c.name} · ${n} cables. Click to hide or show; double-click to show only this one.`}>
                    <button
                      aria-pressed={!off}
                      className={cn(
                        "inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-xs font-semibold tabular-nums transition-colors hover:bg-muted",
                        off && "border-dashed text-muted-foreground opacity-50",
                      )}
                      onMouseEnter={() => set({ hoverCircuit: c.id })}
                      onMouseLeave={() => set({ hoverCircuit: null })}
                      onClick={() => toggle(c.id)}
                      onDoubleClick={() => only(c.id)}
                    >
                      <Swatch colour={c.demo ? "#94a3b8" : circuitColour(t, c.id)} className={cn("size-2", off && "opacity-30")} />
                      {c.label}
                    </button>
                  </Tip>
                );
              })}
            </div>
          );
        })}
      </div>
      <ToggleGroup
        value={[layout]}
        onValueChange={(v: string[]) => v[0] !== undefined && set({ layout: v[0] as "plan" | "both" | "3d" })}
        variant="outline"
        size="sm"
        className="shrink-0"
        aria-label="Plan or 3D"
      >
        <ToggleGroupItem value="plan">Plan</ToggleGroupItem>
        <ToggleGroupItem value="both">Both</ToggleGroupItem>
        <ToggleGroupItem value="3d">3D</ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}

/* ---------- shared: Route summary + the variant switcher ---------- */

function SummaryStrip({ r, className }: { r: RouteResult; className?: string }) {
  const s = r.summary;
  return (
    <div className={cn("z-10 flex items-center gap-3 rounded-lg border bg-background/95 px-3 py-1.5 text-sm whitespace-nowrap shadow-sm backdrop-blur", className)}>
      <span className="text-xs text-muted-foreground">Route summary</span>
      <span className="tabular-nums">{s.lengthM.toFixed(0)} m cable</span>
      <Separator orientation="vertical" className="h-4" />
      <span className="tabular-nums">{s.drills} Drill points</span>
      <Separator orientation="vertical" className="h-4" />
      <span className="tabular-nums">{Math.round(s.trunkShare * 100)}% in Trunk areas</span>
      <Badge variant="outline" className="text-emerald-700 dark:text-emerald-400">
        −4 m
      </Badge>
    </div>
  );
}

export function VariantSwitcher() {
  const variant = useRoutesUi((s) => s.variant);
  const i = VARIANTS.findIndex((v) => v.key === variant);
  const go = (d: number) => setVariant(VARIANTS[(i + d + VARIANTS.length) % VARIANTS.length]!.key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-900 px-1.5 py-1 text-sm text-white shadow-lg ring-1 ring-white/10">
      <button className="grid size-7 place-items-center rounded-full hover:bg-white/15" onClick={() => go(-1)} aria-label="Previous variant">
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
      </button>
      <span className="px-2 tabular-nums">
        {variant} <span className="text-white/60">({VARIANTS[i]!.name})</span>
      </span>
      <button className="grid size-7 place-items-center rounded-full hover:bg-white/15" onClick={() => go(1)} aria-label="Next variant">
        <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
      </button>
    </div>
  );
}
