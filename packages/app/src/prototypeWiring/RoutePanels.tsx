// PROTOTYPE (throwaway, #162): the route views around the 3D scene, three variants (?routes=A|B|C).
//   A  Colour by Circuit + legend: every cable in its Circuit colour; a legend on the left filters
//      Circuits; clicking a run lists the cables there in the right-hand panel.
//   B  Bundles, colour on demand: cables drawn grey, thicker where they share; hover shows one
//      cable's whole route in colour; a chip bar filters; clicking opens a popover at the pointer.
//   C  Attic plan beside 3D: a top-down attic plan of the routes (what 2D would show) linked to the
//      3D view; one list under the plan filters and shows the picked cables.
import { useEffect, type ReactNode } from "react";
import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InspectorPanel, Muted } from "@/components/inspector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { sessionStore, useSession } from "../session/store.ts";
import { circuitColour, type CableRun, type RouteResult } from "./routes.ts";
import { pickedThing, routesStore, setVariant, useRoutes, useRoutesUi, VARIANTS } from "./routesStore.ts";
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
  if (variant === "C")
    return (
      <div className="col-[1/-1] row-[2] grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] border-r bg-background">
          <AtticPlan r={r} t={t} />
          <CableList r={r} t={t} className="max-h-64 border-t" />
        </div>
        <div className="relative grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] [grid-template-areas:'stage']">
          {stage}
          {controls}
          <SummaryStrip r={r} className="absolute top-[3.25rem] left-3" />
        </div>
      </div>
    );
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

function LevelPicker() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  if (plan === null) return null;
  return (
    <NativeSelect
      className="w-full"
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
  const lit = cable !== null ? new Set([cable]) : picked !== null ? new Set(pickedThing(r, picked)?.cableIds ?? []) : null;
  const cabs = r.cables.filter((c) => !hidden.includes(c.circuitId));
  // Plan view: only what runs in the attic or the wall zone, offset per cable like the 3D bundles.
  return (
    <div className="relative min-h-0">
      <div className="absolute top-2 left-2 z-10 flex items-center gap-2">
        <LevelPicker />
      </div>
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

/* ---------- shared: Route summary + the variant switcher ---------- */

function SummaryStrip({ r, className }: { r: RouteResult; className?: string }) {
  const s = r.summary;
  return (
    <div className={cn("z-10 flex items-center gap-3 rounded-lg border bg-background/95 px-3 py-1.5 text-sm shadow-sm backdrop-blur", className)}>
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
