// PROTOTYPE (throwaway, branch prototype/bom-view, ticket #234): the pieces every BOM layout shares.
// Variant pill, totals, the no-route banner, cable / conduit / parts / Joints / Drill point / Segment
// tables, the CSV dialog, the print preview, the plan sketch with Segment numbers, and the
// highlight that a picked Segment draws on the real 2D plan.
import {
  Alert02Icon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  Csv01Icon,
  Location01Icon,
  PrinterIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { routingStore, useRouting } from "../routing/routingStore.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { useProto } from "../prototypeProtection/model.ts";
import { csvFiles, csvText, downloadCsv, type CsvDialect, type CsvShape } from "./csv.ts";
import {
  BOM_SETTINGS,
  BOM_VARIANTS,
  bomStore,
  computeBom,
  conduitText,
  fmtM,
  fmtPct,
  KIND_LABEL,
  type Bom,
  type BomSegment,
  type Core,
  type JointRow,
  type PartGroup,
  type Piece,
} from "./model.ts";

export function useBom(): Bom | null {
  const plan = useSession((s) => s.plan);
  const result = useRouting((s) => s.result);
  useProto((s) => s.o);
  useProto((s) => s.rcbo);
  return plan === null ? null : computeBom(plan, result);
}

export const useBomUi = bomStore;

/* ---------- Variant pill ---------- */

export function switchBomVariant(v: (typeof BOM_VARIANTS)[number]["key"]) {
  const b = bomStore.getState();
  b.setVariant(v);
  const tab = layoutStore.getState().tab;
  if (v === "C") {
    b.setPanelOpen(true);
    if (tab === "bom") layoutStore.getState().setTab("plan");
  } else {
    b.setPanelOpen(false);
    layoutStore.getState().setTab("bom");
  }
}

export function BomPill() {
  const variant = useBomUi((s) => s.variant);
  const i = BOM_VARIANTS.findIndex((v) => v.key === variant);
  const go = (d: number) => switchBomVariant(BOM_VARIANTS[(i + d + BOM_VARIANTS.length) % BOM_VARIANTS.length]!.key);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (!e.altKey || el.closest("input,textarea,select,[contenteditable]")) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div className="no-print fixed bottom-12 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-1 rounded-full bg-foreground px-1.5 py-1 text-xs text-background shadow-lg">
      <button type="button" className="grid size-6 place-items-center rounded-full hover:bg-background/15" onClick={() => go(-1)} aria-label="Previous variant">
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-3.5" />
      </button>
      <span className="px-2 font-medium tabular-nums">
        BOM {variant} · {BOM_VARIANTS[i]!.name}
      </span>
      <button type="button" className="grid size-6 place-items-center rounded-full hover:bg-background/15" onClick={() => go(1)} aria-label="Next variant">
        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
      </button>
      <span className="pr-2 pl-1 text-background/60">Alt ← →</span>
    </div>
  );
}

/* ---------- Going to the plan ---------- */

/** Shows a Segment on the real plan: Plan tab, its Level and mode, the run picked (its cables lit in 2D and 3D). */
export function showSegmentOnPlan(bom: Bom, no: string) {
  const s = bom.segmentByNo.get(no);
  if (s === undefined) return;
  const at = () => sessionStore.getState();
  layoutStore.getState().setTab("plan");
  if (at().activeLevelId !== s.levelId) at().setActiveLevel(s.levelId);
  at().setMode(s.kind === "attic" ? "attic" : "floor");
  routingStore.getState().setRoutesOn(true);
  routingStore.getState().pick({ kind: "run", segmentId: s.routeSegmentId, a: s.a, b: s.b, cableIds: s.cableIds });
  at().reveal({ x: s.mid.x, y: s.mid.y });
  bomStore.getState().setSegment(no);
  if (bomStore.getState().variant !== "C") bomStore.getState().setFromBom(no);
}

/** Lights a Segment on the real plan without leaving the page (variant C). */
export function lightSegment(bom: Bom, no: string | null) {
  bomStore.getState().setSegment(no);
  if (no === null) {
    routingStore.getState().clearPick();
    return;
  }
  if (layoutStore.getState().tab !== "plan") {
    showSegmentOnPlan(bom, no);
    return;
  }
  const s = bom.segmentByNo.get(no)!;
  const at = () => sessionStore.getState();
  if (at().activeLevelId !== s.levelId) at().setActiveLevel(s.levelId);
  at().setMode(s.kind === "attic" ? "attic" : "floor");
  routingStore.getState().pick({ kind: "run", segmentId: s.routeSegmentId, a: s.a, b: s.b, cableIds: s.cableIds });
  // The panel is where the BOM lives in C: the pick must not open the Inspector over it.
  layoutStore.getState().setInspectorOpen(false);
}

function showDeviceOnPlan(deviceId: string) {
  layoutStore.getState().setTab("plan");
  const at = () => sessionStore.getState();
  at().setMode("floor");
  at().setTool("select");
  at().select([{ kind: "device", id: deviceId }] as never);
}

export function BackToBom() {
  const from = useBomUi((s) => s.fromBom);
  const variant = useBomUi((s) => s.variant);
  const tab = useLayout((s) => s.tab);
  const bom = useBom();
  if (from === null || variant === "C" || tab !== "plan" || bom === null) return null;
  const s = bom.segmentByNo.get(from);
  return (
    <div className="no-print fixed bottom-24 left-1/2 z-[55] flex -translate-x-1/2 items-center gap-2 rounded-xl border bg-popover py-1.5 pr-1.5 pl-3 text-[13px] shadow-lg">
      <SegChip no={from} />
      <span className="font-medium">{s?.place}</span>
      <span className="text-muted-foreground">{s ? fmtM(s.lengthM) : ""}</span>
      <Button
        size="sm"
        className="ml-2"
        onClick={() => {
          layoutStore.getState().setTab("bom");
          bomStore.getState().setFromBom(null);
        }}
      >
        Back to BOM
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Close"
        onClick={() => {
          bomStore.getState().setFromBom(null);
          bomStore.getState().setSegment(null);
          routingStore.getState().clearPick();
        }}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
      </Button>
    </div>
  );
}

/* ---------- Small bits ---------- */

export function CircuitChip({ label, color }: { label: string; color: string }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums">
      <span aria-hidden="true" className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

export function SegChip({ no, active, onClick }: { no: string; active?: boolean; onClick?: () => void }) {
  const El = onClick ? "button" : "span";
  return (
    <El
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "inline-flex h-[18px] shrink-0 items-center rounded-[5px] border px-1 font-mono text-[11px] leading-4 font-semibold tabular-nums",
        active ? "border-amber-400 bg-amber-300/40 text-foreground" : "border-border bg-background text-foreground/80",
        onClick && "hover:border-foreground/40",
      )}
    >
      {no}
    </El>
  );
}

export function CoreDots({ cores }: { cores: readonly Core[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
      {cores.map((c, i) => (
        <span key={i} className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="size-2 rounded-full ring-1 ring-black/10" style={{ background: c.css }} />
          {c.role}
        </span>
      ))}
    </span>
  );
}

const th = "h-8 px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";
const td = "px-2 py-1.5 align-top";
const num = "text-right tabular-nums whitespace-nowrap";

export function SectionTitle({ id, title, meta, right }: { id?: string; title: string; meta?: ReactNode; right?: ReactNode }) {
  return (
    <div id={id} className="flex scroll-mt-4 items-baseline gap-2 pb-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {meta !== undefined && <span className="text-xs text-muted-foreground">{meta}</span>}
      <span className="flex-1" />
      {right}
    </div>
  );
}

/* ---------- Totals and banner ---------- */

export function TotalsStrip({ bom, compact = false }: { bom: Bom; compact?: boolean }) {
  const items: [string, string][] = [
    ["Cable", `${bom.totals.cableM} m`],
    ["Conduit", `${bom.totals.conduitM} m`],
    ["Boxes", String(bom.totals.boxes)],
    ["Wagos", String(bom.totals.wagos)],
    ["Drill points", String(bom.totals.drills)],
    ["Segments", String(bom.totals.segments)],
  ];
  return (
    <dl className={cn("grid grid-cols-6 gap-2", compact && "gap-1.5")}>
      {items.map(([k, v]) => (
        <div key={k} className={cn("rounded-lg bg-muted/50 px-3 py-2 ring-1 ring-border", compact && "px-2.5 py-1.5")}>
          <dt className="text-[11px] leading-4 text-muted-foreground">{k}</dt>
          <dd className={cn("text-base leading-6 font-semibold tabular-nums", compact && "text-sm leading-5")}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function NoRouteBanner({ bom, className }: { bom: Bom; className?: string }) {
  if (bom.noRoute.length === 0) return null;
  const n = bom.noRoute.length;
  return (
    <div role="note" className={cn("rounded-lg bg-warning/10 px-3 py-2.5 text-[13px] ring-1 ring-warning/30", className)}>
      <p className="flex items-center gap-2 font-medium">
        <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-4 text-warning" />
        {n === 1 ? "1 cable has no route and is not counted." : `${n} cables have no route and are not counted.`}
      </p>
      <ul className="mt-1.5 flex flex-col gap-1 pl-6">
        {bom.noRoute.map((r) => (
          <li key={r.cableId} className="flex items-center gap-2">
            <CircuitChip label={r.circuitLabel} color={r.color} />
            <span className="min-w-0 truncate">
              {r.from} → {r.to}
            </span>
            {r.deviceId !== null && (
              <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => showDeviceOnPlan(r.deviceId!)}>
                Show on plan
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 pl-6 text-xs text-muted-foreground">
        Totals, conduit and Segments leave it out. Move a box or a Waypoint so it routes, then the BOM counts it.
      </p>
    </div>
  );
}

/* ---------- Cables ---------- */

export function CablesTable({ bom, onSegment }: { bom: Bom; onSegment?: (no: string) => void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const singles = bom.pieces.filter((p) => p.single);
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b">
          <th className={cn(th, "w-6")} />
          <th className={th}>Type</th>
          <th className={cn(th, "text-right")}>Pieces</th>
          <th className={cn(th, "text-right")}>Needed</th>
          <th className={th}>Buy</th>
        </tr>
      </thead>
      <tbody>
        {bom.cables.map((c) => (
          <Fragment key={c.type.id}>
            <tr className="cursor-pointer border-b hover:bg-muted/40" onClick={() => toggle(c.type.id)}>
              <td className={td}>
                <HugeiconsIcon
                  icon={ArrowDown01Icon}
                  strokeWidth={2}
                  className={cn("size-3.5 text-muted-foreground transition-transform", !open.has(c.type.id) && "-rotate-90")}
                />
              </td>
              <td className={cn(td, "font-medium")}>{c.type.name}</td>
              <td className={cn(td, num)}>{c.pieces.length}</td>
              <td className={cn(td, num, "font-semibold")}>{c.metres} m</td>
              <td className={cn(td, "text-muted-foreground")}>{c.buy}</td>
            </tr>
            {open.has(c.type.id) && (
              <tr className="border-b bg-muted/20">
                <td />
                <td colSpan={4} className="px-2 pt-1 pb-2">
                  <PiecesTable pieces={c.pieces} onSegment={onSegment} />
                </td>
              </tr>
            )}
          </Fragment>
        ))}
        {bom.wires.length > 0 && (
          <>
            <tr className="cursor-pointer border-b hover:bg-muted/40" onClick={() => toggle("mcu")}>
              <td className={td}>
                <HugeiconsIcon
                  icon={ArrowDown01Icon}
                  strokeWidth={2}
                  className={cn("size-3.5 text-muted-foreground transition-transform", !open.has("mcu") && "-rotate-90")}
                />
              </td>
              <td className={cn(td, "font-medium")}>
                MCu (H07V-U) single cores
                <span className="ml-2 text-xs font-normal text-muted-foreground">you switched {singles.length} cable</span>
              </td>
              <td className={cn(td, num)}>{singles.length}</td>
              <td className={cn(td, num, "font-semibold")}>{bom.wires.reduce((s, w) => s + w.metres, 0)} m</td>
              <td className={cn(td, "text-muted-foreground")}>per colour below</td>
            </tr>
            {bom.wires.map((w) => (
              <tr key={w.colour} className="border-b text-muted-foreground">
                <td />
                <td className={cn(td, "pl-4")}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full ring-1 ring-black/10" style={{ background: w.css }} />
                    MCu {w.mm2} {w.colour}
                  </span>
                </td>
                <td className={cn(td, num)}>{w.pieces}</td>
                <td className={cn(td, num, "text-foreground")}>{w.metres} m</td>
                <td className={td}>{w.buy}</td>
              </tr>
            ))}
            {open.has("mcu") && (
              <tr className="border-b bg-muted/20">
                <td />
                <td colSpan={4} className="px-2 pt-1 pb-2">
                  <PiecesTable pieces={singles} onSegment={onSegment} />
                </td>
              </tr>
            )}
          </>
        )}
      </tbody>
    </table>
  );
}

export function PiecesTable({
  pieces,
  onSegment,
  onHover,
  showType = false,
}: {
  pieces: readonly Piece[];
  onSegment?: (no: string) => void;
  onHover?: (p: Piece | null) => void;
  showType?: boolean;
}) {
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr className="border-b">
          <th className={cn(th, "h-7")}>Circuit</th>
          {showType && <th className={cn(th, "h-7")}>Type</th>}
          <th className={cn(th, "h-7")}>From → To</th>
          <th className={cn(th, "h-7")}>Conductors</th>
          <Tooltip>
            <TooltipTrigger render={<th className={cn(th, "h-7 text-right underline decoration-dotted underline-offset-2")} />}>
              Route + slack + waste
            </TooltipTrigger>
            <TooltipContent className="max-w-72">
              Routed length, then {BOM_SETTINGS.boxSlackM * 100} cm per box end ({BOM_SETTINGS.boardSlackM} m at the board),
              then {BOM_SETTINGS.cableWastePct} % waste. Change them in Project settings → BOM.
            </TooltipContent>
          </Tooltip>
          <th className={cn(th, "h-7 text-right")}>Piece</th>
          <th className={cn(th, "h-7")}>Segments</th>
        </tr>
      </thead>
      <tbody>
        {pieces.map((p) => (
          <tr
            key={p.cableId}
            className="border-b border-border/60 last:border-0"
            onMouseEnter={() => onHover?.(p)}
            onMouseLeave={() => onHover?.(null)}
          >
            <td className={cn(td, "py-1")}>
              <CircuitChip label={p.circuitLabel} color={p.color} />
            </td>
            {showType && <td className={cn(td, "py-1 whitespace-nowrap")}>{p.single ? "MCu 1.5" : p.typeName.replace("MBCu (NYM-J) ", "")}</td>}
            <td className={cn(td, "py-1")}>
              {p.from} → {p.to}
            </td>
            <td className={cn(td, "py-1")}>
              <CoreDots cores={p.cores} />
            </td>
            <td className={cn(td, num, "py-1 text-muted-foreground")}>
              {p.routedM.toFixed(1)} + {p.slackM.toFixed(1)} + {p.wasteM.toFixed(1)}
            </td>
            <td className={cn(td, num, "py-1 font-semibold")}>{p.pieceM.toFixed(1)} m</td>
            <td className={cn(td, "py-1")}>
              <span className="flex flex-wrap gap-0.5">
                {p.segments.slice(0, 6).map((no) => (
                  <SegChip key={no} no={no} onClick={onSegment ? () => onSegment(no) : undefined} />
                ))}
                {p.segments.length > 6 && <span className="text-muted-foreground">+{p.segments.length - 6}</span>}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------- Conduit ---------- */

export function ConduitTable({ bom }: { bom: Bom }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr className="border-b">
          <th className={th}>Diameter</th>
          <th className={cn(th, "text-right")}>Needed</th>
          <th className={th}>Buy</th>
          <th className={cn(th, "text-right")}>Segments</th>
        </tr>
      </thead>
      <tbody>
        {bom.conduits.map((c) => (
          <tr key={`${c.grade}${c.nominal}`} className="border-b">
            <td className={td}>
              <span className="font-medium">Ø {c.nominal}</span>
              <span className="ml-2 text-xs text-muted-foreground">{c.grade}</span>
            </td>
            <td className={cn(td, num, "font-semibold")}>{c.metres} m</td>
            <td className={cn(td, "text-muted-foreground")}>{c.sticks} {c.sticks === 1 ? "stick" : "sticks"} of 3 m</td>
            <td className={cn(td, num, "text-muted-foreground")}>{c.segments}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------- Parts ---------- */

export function PartsTable({ groups, cols = 1 }: { groups: readonly PartGroup[]; cols?: 1 | 2 }) {
  return (
    <div className={cn("grid gap-x-8 gap-y-4", cols === 2 && "grid-cols-2")}>
      {groups.map((g) => (
        <div key={g.title}>
          <h3 className="pb-1 text-xs font-semibold text-foreground/80">{g.title}</h3>
          <table className="w-full border-collapse text-[13px]">
            <tbody>
              {g.rows.map((r, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className={cn(td, "pl-0")}>
                    {r.item}
                    {r.spec && <span className="ml-2 text-xs text-muted-foreground">{r.spec}</span>}
                    {r.note && <span className="ml-2 text-xs text-muted-foreground/70">· {r.note}</span>}
                  </td>
                  <td className={cn(td, num, "w-16 pr-0 font-semibold")}>× {r.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

export function DrillsTable({ bom }: { bom: Bom }) {
  if (bom.drills.length === 0) return <p className="text-muted-foreground">No Drill points (routes not worked out yet).</p>;
  return (
    <table className="w-full border-collapse text-[13px]">
      <tbody>
        {bom.drills.map((d, i) => (
          <tr key={i} className="border-b last:border-0">
            <td className={cn(td, "pl-0")}>
              {d.item}
              <span className="ml-2 text-xs text-muted-foreground">{d.spec}</span>
            </td>
            <td className={cn(td, num, "w-16 pr-0 font-semibold")}>× {d.qty}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------- Joints ---------- */

export function JointsSwitch() {
  const value = useBomUi((s) => s.joints);
  return (
    <div className="inline-flex rounded-lg bg-muted p-0.5">
      {(
        [
          ["total", "Totals"],
          ["box", "Per box"],
          ["circuit", "Per Circuit"],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => bomStore.getState().setJoints(v)}
          className={cn(
            "h-7 rounded-md px-2.5 text-xs font-medium text-muted-foreground",
            value === v && "bg-background text-foreground shadow-xs",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const wagoText = (rows: readonly JointRow[]) => {
  const t = rows.reduce(
    (a, j) => ({ 2: a[2] + j.wago[2], 3: a[3] + j.wago[3], 5: a[5] + j.wago[5], j: a.j + j.jumpers }),
    { 2: 0, 3: 0, 5: 0, j: 0 },
  );
  return [
    t[5] > 0 && `${t[5]}× Wago 5`,
    t[3] > 0 && `${t[3]}× Wago 3`,
    t[2] > 0 && `${t[2]}× Wago 2`,
    t.j > 0 && `${t.j} jumper${t.j > 1 ? "s" : ""}`,
  ]
    .filter(Boolean)
    .join(" · ");
};

export function JointsBlock({ bom }: { bom: Bom }) {
  const view = useBomUi((s) => s.joints);
  const boxes = useMemo(() => {
    const m = new Map<string, JointRow[]>();
    for (const j of bom.joints) m.set(j.locId, [...(m.get(j.locId) ?? []), j]);
    return [...m.values()];
  }, [bom]);
  const circuits = useMemo(() => {
    const m = new Map<string, JointRow[]>();
    for (const j of bom.joints) m.set(j.circuitId, [...(m.get(j.circuitId) ?? []), j]);
    return [...m.values()].sort((a, b) => a[0]!.circuitLabel.localeCompare(b[0]!.circuitLabel, undefined, { numeric: true }));
  }, [bom]);
  if (view === "total") {
    const t = bom.wagoTotals;
    return (
      <div className="flex flex-col gap-2">
        <table className="w-full border-collapse text-[13px]">
          <tbody>
            {(
              [
                ["Wago 221-415", "5 conductors", t[5]],
                ["Wago 221-413", "3 conductors", t[3]],
                ["Wago 221-412", "2 conductors", t[2]],
                ["Jumper", "MCu 1.5, 10 cm, joins two Wago 5 past 5 conductors", t.jumpers],
              ] as const
            )
              .filter((r) => r[2] > 0)
              .map(([item, spec, qty]) => (
                <tr key={item} className="border-b last:border-0">
                  <td className={cn(td, "pl-0")}>
                    {item}
                    <span className="ml-2 text-xs text-muted-foreground">{spec}</span>
                  </td>
                  <td className={cn(td, num, "w-16 pr-0 font-semibold")}>× {qty}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground">
          {bom.joints.length} Joints in {boxes.length} boxes: one per Circuit per conductor (N, PE, L, Ls) where 2 or more meet.
        </p>
      </div>
    );
  }
  const groups = view === "box" ? boxes : circuits;
  return (
    <div className="flex flex-col divide-y rounded-lg ring-1 ring-border">
      {groups.map((rows) => {
        const first = rows[0]!;
        const sub = new Map<string, JointRow[]>();
        for (const j of rows) {
          const k = view === "box" ? j.circuitId : j.locId;
          sub.set(k, [...(sub.get(k) ?? []), j]);
        }
        return (
          <div key={view === "box" ? first.locId : first.circuitId} className="px-3 py-2">
            <div className="flex items-center gap-2">
              {view === "box" ? (
                <>
                  <span className="font-medium">{first.locName}</span>
                  <span className="text-xs text-muted-foreground">{first.locKind}</span>
                </>
              ) : (
                <CircuitChip label={first.circuitLabel} color={first.color} />
              )}
              <span className="flex-1" />
              <span className="text-xs font-medium tabular-nums">{wagoText(rows)}</span>
            </div>
            <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
              {[...sub.values()].map((js) => (
                <li key={view === "box" ? js[0]!.circuitId : js[0]!.locId} className="flex flex-wrap items-center gap-x-2">
                  {view === "box" ? (
                    <CircuitChip label={js[0]!.circuitLabel} color={js[0]!.color} />
                  ) : (
                    <span className="min-w-40 text-foreground/80">{js[0]!.locName}</span>
                  )}
                  {js.map((j) => (
                    <span key={j.role} className="whitespace-nowrap">
                      <span className="font-medium text-foreground/80">{j.role}</span> {j.conductors} → {j.connector}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Segments ---------- */

export const calcText = (s: BomSegment) =>
  `${s.cableList}: ${Math.round(s.conduit.areaMm2)} mm² in ${s.conduit.count > 1 ? `${s.conduit.count} × ` : ""}${s.conduit.grade} ${s.conduit.nominal} (inner Ø ${s.conduit.inner}, ${Math.round(s.conduit.conduitAreaMm2)} mm²) = ${fmtPct(s.conduit.fillPct)}, limit ${s.conduit.limitPct} % for ${s.conduit.limitPct === 53 ? "1 cable" : s.conduit.limitPct === 31 ? "2 cables" : "3 or more"}`;

export function SegmentsTable({
  bom,
  selected,
  onSelect,
  onHover,
  action,
  highlight,
  dense = false,
}: {
  bom: Bom;
  selected: string | null;
  onSelect: (no: string | null) => void;
  onHover?: (no: string | null) => void;
  /** What the open row offers: go to the plan, or nothing (the plan is already beside it). */
  action?: (s: BomSegment) => ReactNode;
  highlight?: ReadonlySet<string>;
  dense?: boolean;
}) {
  const plan = useSession((s) => s.plan);
  const colorOf = useMemo(() => {
    const m = new Map<string, { label: string; color: string }>();
    for (const p of bom.pieces) m.set(p.cableId, { label: p.circuitLabel, color: p.color });
    return m;
  }, [bom]);
  useEffect(() => {
    if (selected === null) return;
    document.querySelector(`[data-seg-row="${selected}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  void plan;
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead className="sticky top-0 z-10 bg-background">
        <tr className="border-b">
          <th className={cn(th, "w-12")}>No.</th>
          <th className={th}>Place</th>
          <th className={cn(th, "text-right")}>Length</th>
          <th className={th}>Cables</th>
          <th className={th}>Conduit</th>
          <th className={cn(th, "text-right")}>Fill</th>
        </tr>
      </thead>
      <tbody>
        {bom.segments.map((s) => {
          const open = selected === s.no;
          const lit = highlight?.has(s.no) ?? false;
          return (
            <Fragment key={s.no}>
              <tr
                data-seg-row={s.no}
                className={cn(
                  "cursor-pointer border-b hover:bg-muted/40",
                  open && "bg-amber-300/15 hover:bg-amber-300/20",
                  lit && !open && "bg-amber-300/10",
                )}
                onClick={() => onSelect(open ? null : s.no)}
                onMouseEnter={() => onHover?.(s.no)}
                onMouseLeave={() => onHover?.(null)}
              >
                <td className={cn(td, dense && "py-1")}>
                  <SegChip no={s.no} active={open || lit} />
                </td>
                <td className={cn(td, dense && "py-1")}>
                  <span className="block">{s.place}</span>
                  {!dense && <span className="text-xs text-muted-foreground">{KIND_LABEL[s.kind]}</span>}
                </td>
                <td className={cn(td, num, dense && "py-1")}>{fmtM(s.lengthM)}</td>
                <td className={cn(td, "tabular-nums", dense && "py-1")}>{s.cableList}</td>
                <td className={cn(td, "whitespace-nowrap", dense && "py-1")}>
                  {conduitText(s.conduit)}
                  <span className="ml-1.5 text-xs text-muted-foreground">{s.conduit.grade}</span>
                </td>
                <td className={cn(td, num, dense && "py-1", s.conduit.fillPct > 35 && "text-foreground", s.conduit.fillPct <= 35 && "text-muted-foreground")}>
                  {fmtPct(s.conduit.fillPct)}
                </td>
              </tr>
              {open && (
                <tr className="border-b bg-amber-300/10">
                  <td />
                  <td colSpan={5} className="px-2 pt-0.5 pb-2.5">
                    <p className="text-xs leading-5 text-muted-foreground">{calcText(s)}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {s.cableIds.map((id) => {
                        const c = colorOf.get(id);
                        const p = bom.pieces.find((x) => x.cableId === id);
                        return c ? (
                          <span key={id} className="inline-flex items-center gap-1.5 rounded-md bg-background px-1.5 py-0.5 text-xs ring-1 ring-border">
                            <CircuitChip label={c.label} color={c.color} />
                            {p ? `${p.from} → ${p.to}` : ""}
                          </span>
                        ) : null;
                      })}
                    </div>
                    {action && <div className="mt-2">{action(s)}</div>}
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

export function ShowOnPlanButton({ bom, no }: { bom: Bom; no: string }) {
  return (
    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => showSegmentOnPlan(bom, no)}>
      <HugeiconsIcon icon={Location01Icon} strokeWidth={2} />
      Show on plan (2D + 3D)
    </Button>
  );
}

/* ---------- Export ---------- */

export function ExportButtons({ size = "sm" }: { size?: "sm" | "default" }) {
  return (
    <div className="flex items-center gap-1.5">
      <Button size={size} variant="outline" className="gap-1.5" onClick={() => bomStore.getState().setCsvOpen(true)}>
        <HugeiconsIcon icon={Csv01Icon} strokeWidth={2} />
        Export CSV
      </Button>
      <Button size={size} variant="outline" className="gap-1.5" onClick={() => bomStore.getState().setPrintOpen(true)}>
        <HugeiconsIcon icon={PrinterIcon} strokeWidth={2} />
        Print
      </Button>
    </div>
  );
}

export function CsvDialog() {
  const open = useBomUi((s) => s.csvOpen);
  const bom = useBom();
  const name = useSession((s) => s.plan?.name ?? "project");
  const [shape, setShape] = useState<CsvShape>("zip");
  const [dialect, setDialect] = useState<CsvDialect>("comma");
  const [file, setFile] = useState("bom.csv");
  if (bom === null) return null;
  const files = csvFiles(bom, name, shape);
  const shown = files.find((f) => f.name === file) ?? files[0]!;
  const preview = csvText({ ...shown, rows: shown.rows.slice(0, 9) }, dialect);
  return (
    <Dialog open={open} onOpenChange={(o) => bomStore.getState().setCsvOpen(o)}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Export CSV</DialogTitle>
          <DialogDescription>For a spreadsheet or a supplier. Cables with no route are left out, as in the BOM.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-6 text-[13px]">
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1.5 text-xs font-semibold text-foreground/80">Files</legend>
            <RadioGroup value={shape} onValueChange={(v) => setShape(v as CsvShape)}>
              <label className="flex items-start gap-2">
                <RadioGroupItem value="one" className="mt-0.5" />
                <span>
                  One file <span className="font-mono text-xs">bom.csv</span>
                  <span className="block text-xs text-muted-foreground">Everything to buy: cables, conduit, parts, Drill points.</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <RadioGroupItem value="zip" className="mt-0.5" />
                <span>
                  Zip with 4 files
                  <span className="block text-xs text-muted-foreground">
                    <span className="font-mono">bom.csv</span> plus the cut list <span className="font-mono">pieces.csv</span>,{" "}
                    <span className="font-mono">segments.csv</span> and <span className="font-mono">joints.csv</span>.
                  </span>
                </span>
              </label>
            </RadioGroup>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1.5 text-xs font-semibold text-foreground/80">Format</legend>
            <RadioGroup value={dialect} onValueChange={(v) => setDialect(v as CsvDialect)}>
              <label className="flex items-start gap-2">
                <RadioGroupItem value="comma" className="mt-0.5" />
                <span>
                  Comma, decimal point <span className="font-mono text-xs">12.4,</span>
                  <span className="block text-xs text-muted-foreground">Standard CSV. Google Sheets, Numbers, English Excel.</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <RadioGroupItem value="semicolon" className="mt-0.5" />
                <span>
                  Semicolon, decimal comma <span className="font-mono text-xs">12,4;</span>
                  <span className="block text-xs text-muted-foreground">What Excel opens directly on a Hungarian system.</span>
                </span>
              </label>
            </RadioGroup>
          </fieldset>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1 pb-1.5">
            {files.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => setFile(f.name)}
                className={cn(
                  "h-7 rounded-md px-2 font-mono text-xs text-muted-foreground",
                  f.name === shown.name && "bg-muted text-foreground",
                )}
              >
                {f.name}
                <span className="ml-1.5 text-muted-foreground">{f.rows.length - 1}</span>
              </button>
            ))}
          </div>
          <pre className="max-h-56 overflow-auto rounded-lg bg-muted/50 p-3 font-mono text-[11px] leading-4 ring-1 ring-border">
            {preview}
            {shown.rows.length > 9 && `… ${shown.rows.length - 9} more rows`}
          </pre>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => bomStore.getState().setCsvOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => downloadCsv(files, dialect, name)}>Download {files.length === 1 ? "bom.csv" : "zip"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Plan sketch with Segment numbers ---------- */

export type SketchLayer = "attic" | "rooms";

export function PlanSketch({
  bom,
  levelId,
  layer,
  selected,
  hover,
  highlight,
  onSelect,
  onHover,
  labels = "auto",
  print = false,
  className,
}: {
  bom: Bom;
  levelId: string;
  layer: SketchLayer;
  selected?: string | null;
  hover?: string | null;
  highlight?: ReadonlySet<string>;
  onSelect?: (no: string) => void;
  onHover?: (no: string | null) => void;
  labels?: "auto" | "all";
  print?: boolean;
  className?: string;
}) {
  const plan = useSession((s) => s.plan);
  if (plan === null) return null;
  const rooms = plan.spaces.filter((s) => s.levelId === levelId && s.kind === "room");
  const pts = rooms.flatMap((r) => (r.kind === "outdoor" ? [] : r.polygon.outline));
  const minX = Math.min(...pts.map((p) => p.x)) - 800;
  const maxX = Math.max(...pts.map((p) => p.x)) + 800;
  const minY = Math.min(...pts.map((p) => p.y)) - 800;
  const maxY = Math.max(...pts.map((p) => p.y)) + 800;
  const w = maxX - minX;
  const h = maxY - minY;
  const u = w / 1000;
  const segs = bom.segments.filter((s) => s.levelId === levelId && (layer === "attic" ? s.kind === "attic" : s.kind !== "attic"));
  const isOn = (no: string) => no === selected || no === hover || (highlight?.has(no) ?? false);
  const flat = (s: BomSegment) => s.edges.filter(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) > 1);
  const ink = print ? "#111" : "var(--foreground)";
  const routeCol = layer === "attic" ? (print ? "#2563eb" : "var(--color-sky-500, #0ea5e9)") : print ? "#525252" : "var(--muted-foreground)";
  // Labels: one per Segment at its longest piece; in auto mode only the longer ones and the lit ones.
  const labelled = segs.filter((s) => labels === "all" || isOn(s.no) || s.lengthM >= 1.6);
  return (
    <svg viewBox={`${minX} ${minY} ${w} ${h}`} className={cn("block h-full w-full", className)} role="img" aria-label="Plan with Segment numbers">
      {rooms.map((r) =>
        r.kind === "outdoor" ? null : (
          <polygon
            key={r.id}
            points={r.polygon.outline.map((p) => `${p.x},${p.y}`).join(" ")}
            fill={print ? "#f5f5f5" : "var(--muted)"}
            fillOpacity={print ? 1 : 0.55}
            stroke={print ? "#a3a3a3" : "var(--border)"}
            strokeWidth={u * 3}
          />
        ),
      )}
      {rooms.map((r) => {
        if (r.kind === "outdoor") return null;
        const o = r.polygon.outline;
        const cx = o.reduce((s, p) => s + p.x, 0) / o.length;
        const cy = o.reduce((s, p) => s + p.y, 0) / o.length;
        return (
          <text key={`n${r.id}`} x={cx} y={cy} textAnchor="middle" fontSize={u * 14} fill={print ? "#a3a3a3" : "var(--muted-foreground)"} opacity={0.8}>
            {r.name}
          </text>
        );
      })}
      {segs.map((s) => {
        const on = isOn(s.no);
        const lines = flat(s);
        const dots = lines.length === 0;
        return (
          <g
            key={s.no}
            className={onSelect ? "cursor-pointer" : undefined}
            onClick={() => onSelect?.(s.no)}
            onMouseEnter={() => onHover?.(s.no)}
            onMouseLeave={() => onHover?.(null)}
          >
            {on &&
              lines.map(([a, b], i) => (
                <line key={`h${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#facc15" strokeWidth={u * 14} strokeLinecap="round" opacity={0.85} />
              ))}
            {on && dots && <circle cx={s.mid.x} cy={s.mid.y} r={u * 12} fill="#facc15" opacity={0.85} />}
            {lines.map(([a, b], i) => (
              <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={routeCol} strokeWidth={u * (2 + Math.min(4, s.cableIds.length))} strokeLinecap="round" />
            ))}
            {dots && <circle cx={s.mid.x} cy={s.mid.y} r={u * 5} fill={routeCol} />}
            {onSelect &&
              lines.map(([a, b], i) => (
                <line key={`t${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={u * 22} />
              ))}
            {onSelect && dots && <circle cx={s.mid.x} cy={s.mid.y} r={u * 14} fill="transparent" />}
          </g>
        );
      })}
      {labelled.map((s) => {
        const on = isOn(s.no);
        const fs = u * (print ? 11 : 12);
        const wLabel = fs * (0.62 * s.no.length + 0.6);
        const dx = s.edges.every(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) <= 1) ? fs * 1.2 : 0;
        return (
          <g key={`l${s.no}`} pointerEvents="none">
            <rect
              x={s.mid.x + dx - wLabel / 2}
              y={s.mid.y - fs * 0.75}
              width={wLabel}
              height={fs * 1.5}
              rx={fs * 0.3}
              fill={on ? "#fde047" : print ? "#fff" : "var(--background)"}
              stroke={on ? "#ca8a04" : print ? "#737373" : "var(--border)"}
              strokeWidth={u * 1.2}
            />
            <text x={s.mid.x + dx} y={s.mid.y + fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight={600} fill={on ? "#111" : ink} fontFamily="ui-monospace, monospace">
              {s.no}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ---------- The highlight on the real 2D plan ---------- */

export function ProtoBomHighlight({ levelId, scale }: { levelId: string; scale: number }) {
  const segment = useBomUi((s) => s.segment);
  const hover = useBomUi((s) => s.hoverSegment);
  const bom = useBom();
  if (bom === null) return null;
  const nos = [...new Set([segment, hover].filter((x): x is string => x !== null))];
  const px = (n: number) => n / scale;
  return (
    <g pointerEvents="none" data-bom-highlight="">
      {nos.map((no) => {
        const s = bom.segmentByNo.get(no);
        if (s === undefined || s.levelId !== levelId) return null;
        const lines = s.edges.filter(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) > 1);
        return (
          <g key={no} opacity={no === segment ? 0.75 : 0.45}>
            {lines.map(([a, b], i) => (
              <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#facc15" strokeWidth={px(12)} strokeLinecap="round" />
            ))}
            {lines.length === 0 && <circle cx={s.mid.x} cy={s.mid.y} r={px(9)} fill="#facc15" />}
            <g transform={`translate(${s.mid.x} ${s.mid.y})`}>
              <rect x={px(10)} y={px(-9)} width={px(30)} height={px(18)} rx={px(4)} fill="#fde047" stroke="#ca8a04" strokeWidth={px(1)} />
              <text x={px(25)} y={px(4)} textAnchor="middle" fontSize={px(11)} fontWeight={700} fill="#111" fontFamily="ui-monospace, monospace">
                {no}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/* ---------- Print preview ---------- */

const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 12mm; }
  html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
  body > *:not(#bom-print) { display: none !important; }
  #bom-print { position: static !important; inset: auto !important; overflow: visible !important; background: #fff !important; }
  #bom-print .no-print { display: none !important; }
  #bom-print .sheet { box-shadow: none !important; margin: 0 !important; padding: 0 !important; width: auto !important; min-height: 0 !important; break-after: page; }
  #bom-print .sheet:last-child { break-after: auto; }
}`;

function Sheet({ children, page, pages, title }: { children: ReactNode; page: number; pages: number; title: string }) {
  return (
    <section className="sheet mx-auto my-6 flex min-h-[297mm] w-[210mm] flex-col bg-white p-[14mm] text-[10.5pt] leading-snug text-neutral-900 shadow-md">
      <div className="flex-1">{children}</div>
      <footer className="mt-6 flex justify-between border-t border-neutral-300 pt-2 text-[8pt] text-neutral-500">
        <span>{title}</span>
        <span>
          Page {page} of {pages}
        </span>
      </footer>
    </section>
  );
}

const pth = "border-b border-neutral-400 py-1 pr-2 text-left text-[8.5pt] font-semibold text-neutral-600";
const ptd = "border-b border-neutral-200 py-1 pr-2 align-top";

export function PrintPreview() {
  const open = useBomUi((s) => s.printOpen);
  const bom = useBom();
  const plan = useSession((s) => s.plan);
  const [cut, setCut] = useState(true);
  const [sketch, setSketch] = useState(true);
  const [joints, setJoints] = useState(false);
  if (!open || bom === null || plan === null) return null;
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const title = `${plan.name} · Bill of materials · ${date}`;
  const levels = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm);
  const sheets: ReactNode[] = [];
  sheets.push(
    <>
      <header className="mb-5 flex items-end justify-between border-b-2 border-neutral-900 pb-2">
        <div>
          <p className="text-[8.5pt] tracking-wide text-neutral-500 uppercase">Bill of materials</p>
          <h1 className="text-[18pt] leading-tight font-semibold">{plan.name}</h1>
        </div>
        <p className="text-right text-[8.5pt] text-neutral-500">
          {date}
          <br />
          Wirepath · from the current routes
        </p>
      </header>
      <p className="mb-4 text-[9pt] text-neutral-600">
        Cable {bom.totals.cableM} m · Conduit {bom.totals.conduitM} m · Boxes {bom.totals.boxes} · Wagos {bom.totals.wagos} · Drill points{" "}
        {bom.totals.drills} · Segments {bom.totals.segments}. Lengths include {BOM_SETTINGS.boxSlackM * 100} cm per box end,{" "}
        {BOM_SETTINGS.boardSlackM} m at the board and {BOM_SETTINGS.cableWastePct} % waste.
      </p>
      {bom.noRoute.length > 0 && (
        <p className="mb-4 border border-neutral-900 px-2 py-1.5 text-[9pt]">
          <b>Not counted:</b> {bom.noRoute.length} cable{bom.noRoute.length > 1 ? "s have" : " has"} no route (
          {bom.noRoute.map((r) => `${r.circuitLabel} ${r.from} → ${r.to}`).join("; ")}).
        </p>
      )}
      <h2 className="mb-1 text-[11pt] font-semibold">Cable</h2>
      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr>
            <th className={pth}>Type</th>
            <th className={cn(pth, "text-right")}>Pieces</th>
            <th className={cn(pth, "text-right")}>Needed</th>
            <th className={pth}>Buy</th>
            <th className={cn(pth, "w-8")}>✓</th>
          </tr>
        </thead>
        <tbody>
          {bom.cables.map((c) => (
            <tr key={c.type.id}>
              <td className={ptd}>{c.type.name}</td>
              <td className={cn(ptd, "text-right tabular-nums")}>{c.pieces.length}</td>
              <td className={cn(ptd, "text-right font-semibold tabular-nums")}>{c.metres} m</td>
              <td className={ptd}>{c.buy}</td>
              <td className={ptd}>☐</td>
            </tr>
          ))}
          {bom.wires.map((w) => (
            <tr key={w.colour}>
              <td className={ptd}>
                MCu (H07V-U) {w.mm2} {w.colour}
              </td>
              <td className={cn(ptd, "text-right tabular-nums")}>{w.pieces}</td>
              <td className={cn(ptd, "text-right font-semibold tabular-nums")}>{w.metres} m</td>
              <td className={ptd}>{w.buy}</td>
              <td className={ptd}>☐</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2 className="mb-1 text-[11pt] font-semibold">Conduit</h2>
      <table className="mb-5 w-full border-collapse">
        <thead>
          <tr>
            <th className={pth}>Diameter</th>
            <th className={pth}>Grade</th>
            <th className={cn(pth, "text-right")}>Needed</th>
            <th className={pth}>Buy</th>
            <th className={cn(pth, "w-8")}>✓</th>
          </tr>
        </thead>
        <tbody>
          {bom.conduits.map((c) => (
            <tr key={`${c.grade}${c.nominal}`}>
              <td className={ptd}>Ø {c.nominal}</td>
              <td className={cn(ptd, "text-neutral-500")}>{c.grade}</td>
              <td className={cn(ptd, "text-right font-semibold tabular-nums")}>{c.metres} m</td>
              <td className={ptd}>{c.sticks} {c.sticks === 1 ? "stick" : "sticks"} of 3 m</td>
              <td className={ptd}>☐</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2 className="mb-1 text-[11pt] font-semibold">Drill points</h2>
      <table className="w-full border-collapse">
        <tbody>
          {bom.drills.map((d, i) => (
            <tr key={i}>
              <td className={ptd}>
                {d.item} <span className="text-neutral-500">{d.spec}</span>
              </td>
              <td className={cn(ptd, "w-16 text-right font-semibold tabular-nums")}>× {d.qty}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>,
  );
  sheets.push(
    <>
      <h2 className="mb-2 text-[11pt] font-semibold">Parts</h2>
      <div className="grid grid-cols-2 gap-x-8 gap-y-4">
        {bom.parts.map((g) => (
          <div key={g.title} className="break-inside-avoid">
            <h3 className="mb-0.5 text-[9pt] font-semibold text-neutral-600">{g.title}</h3>
            <table className="w-full border-collapse">
              <tbody>
                {g.rows.map((r, i) => (
                  <tr key={i}>
                    <td className={ptd}>
                      {r.item} {r.spec && <span className="text-neutral-500">{r.spec}</span>}
                    </td>
                    <td className={cn(ptd, "w-12 text-right font-semibold tabular-nums")}>× {r.qty}</td>
                    <td className={cn(ptd, "w-6")}>☐</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </>,
  );
  if (joints)
    sheets.push(
      <>
        <h2 className="mb-2 text-[11pt] font-semibold">Joints per box</h2>
        <table className="w-full border-collapse text-[9pt]">
          <thead>
            <tr>
              <th className={pth}>Box</th>
              <th className={pth}>Circuit</th>
              <th className={pth}>Joints</th>
            </tr>
          </thead>
          <tbody>
            {[...new Map(bom.joints.map((j) => [`${j.locId}|${j.circuitId}`, bom.joints.filter((x) => x.locId === j.locId && x.circuitId === j.circuitId)])).values()].map((js) => (
              <tr key={`${js[0]!.locId}${js[0]!.circuitId}`}>
                <td className={ptd}>{js[0]!.locName}</td>
                <td className={ptd}>{js[0]!.circuitLabel}</td>
                <td className={ptd}>{js.map((j) => `${j.role} ${j.conductors} → ${j.connector}`).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>,
    );
  sheets.push(
    <>
      <h2 className="mb-1 text-[11pt] font-semibold">Segments: cables and conduit per run</h2>
      <p className="mb-2 text-[8.5pt] text-neutral-500">
        A Segment is a stretch where the same cables lie together. Numbers match the plan{sketch ? " on the next page" : ""}.
      </p>
      <table className="w-full border-collapse text-[8.5pt]">
        <thead>
          <tr>
            <th className={pth}>No.</th>
            <th className={pth}>Place</th>
            <th className={cn(pth, "text-right")}>Length</th>
            <th className={pth}>Cables</th>
            <th className={pth}>Conduit</th>
            <th className={cn(pth, "text-right")}>Fill</th>
          </tr>
        </thead>
        <tbody>
          {bom.segments.map((s) => (
            <tr key={s.no} className="break-inside-avoid">
              <td className={cn(ptd, "font-mono font-semibold")}>{s.no}</td>
              <td className={ptd}>{s.place}</td>
              <td className={cn(ptd, "text-right tabular-nums")}>{fmtM(s.lengthM)}</td>
              <td className={ptd}>{s.cableList}</td>
              <td className={ptd}>
                {conduitText(s.conduit)} <span className="text-neutral-500">{s.conduit.grade}</span>
              </td>
              <td className={cn(ptd, "text-right tabular-nums")}>
                {fmtPct(s.conduit.fillPct)} <span className="text-neutral-400">/ {s.conduit.limitPct}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>,
  );
  if (sketch)
    for (const l of levels)
      for (const layer of ["attic", "rooms"] as const)
        sheets.push(
          <>
            <h2 className="mb-1 text-[11pt] font-semibold">
              {l.name} · {layer === "attic" ? "attic runs" : "runs in the rooms (Drops, Wall zones, Device stubs)"}
            </h2>
            <p className="mb-3 text-[8.5pt] text-neutral-500">Dots are vertical runs (Drops and Device stubs).</p>
            <div className="h-[220mm] w-full">
              <PlanSketch bom={bom} levelId={l.id} layer={layer} labels="all" print />
            </div>
          </>,
        );
  if (cut)
    sheets.push(
      <>
        <h2 className="mb-1 text-[11pt] font-semibold">Cut list: cable pieces</h2>
        <p className="mb-2 text-[8.5pt] text-neutral-500">
          Piece = route + {BOM_SETTINGS.boxSlackM * 100} cm per box end ({BOM_SETTINGS.boardSlackM} m at the board) + {BOM_SETTINGS.cableWastePct} % waste.
        </p>
        <table className="w-full border-collapse text-[8.5pt]">
          <thead>
            <tr>
              <th className={pth}>Circuit</th>
              <th className={pth}>Type</th>
              <th className={pth}>From → To</th>
              <th className={cn(pth, "text-right")}>Piece</th>
              <th className={pth}>Segments</th>
              <th className={cn(pth, "w-6")}>✓</th>
            </tr>
          </thead>
          <tbody>
            {bom.pieces.map((p) => (
              <tr key={p.cableId} className="break-inside-avoid">
                <td className={cn(ptd, "font-semibold")}>{p.circuitLabel}</td>
                <td className={cn(ptd, "whitespace-nowrap")}>{p.single ? "MCu 1.5 ×4" : p.typeName.replace("MBCu (NYM-J) ", "")}</td>
                <td className={ptd}>
                  {p.from} → {p.to}
                </td>
                <td className={cn(ptd, "text-right font-semibold tabular-nums")}>{p.pieceM.toFixed(1)} m</td>
                <td className={cn(ptd, "font-mono text-[7.5pt] text-neutral-500")}>{p.segments.join(" ")}</td>
                <td className={ptd}>☐</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>,
    );
  return createPortal(
    <div id="bom-print" className="fixed inset-0 z-[100] overflow-auto bg-neutral-200 dark:bg-neutral-800">
      <style>{PRINT_CSS}</style>
      <div className="no-print sticky top-0 z-10 flex items-center gap-4 border-b bg-background px-4 py-2 text-[13px] text-foreground shadow-sm">
        <span className="font-semibold">Print preview</span>
        <span className="text-muted-foreground">A4 · {sheets.length} pages</span>
        <span className="flex-1" />
        {(
          [
            ["Plan with Segment numbers", sketch, setSketch],
            ["Cut list (cable pieces)", cut, setCut],
            ["Joints per box", joints, setJoints],
          ] as const
        ).map(([label, v, set]) => (
          <label key={label} className="flex items-center gap-2">
            <Checkbox checked={v} onCheckedChange={(c) => set(c === true)} />
            {label}
          </label>
        ))}
        <Button variant="ghost" onClick={() => bomStore.getState().setPrintOpen(false)}>
          Close
        </Button>
        <Button className="gap-1.5" onClick={() => window.print()}>
          <HugeiconsIcon icon={PrinterIcon} strokeWidth={2} />
          Print
        </Button>
      </div>
      {sheets.map((s, i) => (
        <Sheet key={i} page={i + 1} pages={sheets.length} title={title}>
          {s}
        </Sheet>
      ))}
    </div>,
    document.body,
  );
}
