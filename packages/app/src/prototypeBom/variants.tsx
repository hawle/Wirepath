// PROTOTYPE (throwaway, branch prototype/bom-view, ticket #234): the three BOM layouts.
//   A  BOM tab, one page: a document with a contents rail; a Segment row opens, "Show on plan" goes
//      to the Plan tab with the run picked, and a "Back to BOM" pill returns.
//   B  BOM tab, plan + lists: a plan sketch with the Segment numbers on the left, tabs on the right
//      (Segments, Shopping list, Cable pieces, Joints); rows and the sketch pick each other.
//   C  No BOM tab: a BOM panel over the real Plan (top-bar button); hovering a Segment row lights
//      its run on the real plan, clicking picks it.
import { Cancel01Icon, Invoice01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useSession } from "../session/store.ts";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { bomStore, type Piece } from "./model.ts";
import {
  CablesTable,
  ConduitTable,
  DrillsTable,
  ExportButtons,
  JointsBlock,
  JointsSwitch,
  lightSegment,
  NoRouteBanner,
  PartsTable,
  PiecesTable,
  PlanSketch,
  SectionTitle,
  SegmentsTable,
  ShowOnPlanButton,
  showSegmentOnPlan,
  TotalsStrip,
  useBom,
  useBomUi,
  type SketchLayer,
} from "./ui.tsx";

const subtitle = (cables: number, unrouted: number) =>
  `From the current routes: ${cables} cables${unrouted > 0 ? `, ${unrouted} not routed` : ""}. Lengths include slack and waste (Project settings → BOM).`;

/* ---------- A: BOM tab, one page ---------- */

export function BomPageA() {
  const bom = useBom();
  const plan = useSession((s) => s.plan);
  const selected = useBomUi((s) => s.segment);
  if (bom === null || plan === null) return null;
  const protection = bom.parts.filter((g) => g.title.startsWith("Protection"));
  const devices = bom.parts.filter((g) => !g.title.startsWith("Protection") && g.title !== "Joints");
  const nav: [string, string, string][] = [
    ["bom-cables", "Cable", `${bom.totals.cableM} m`],
    ["bom-conduit", "Conduit", `${bom.totals.conduitM} m`],
    ["bom-devices", "Boxes and devices", String(devices.reduce((s, g) => s + g.rows.reduce((t, r) => t + r.qty, 0), 0))],
    ["bom-joints", "Joints", `${bom.totals.wagos} Wagos`],
    ["bom-protection", "Protection", String(protection.reduce((s, g) => s + g.rows.reduce((t, r) => t + r.qty, 0), 0))],
    ["bom-drills", "Drill points", String(bom.totals.drills)],
    ["bom-segments", "Segments", String(bom.totals.segments)],
  ];
  return (
    <div className="grid h-full min-h-0 grid-cols-[13rem_minmax(0,1fr)] text-[13px] leading-5">
      <nav aria-label="BOM sections" className="border-r px-3 py-5">
        <p className="px-2 pb-2 text-xs font-semibold text-muted-foreground">On this page</p>
        <ul className="flex flex-col gap-0.5">
          {nav.map(([id, label, count]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
                }}
                className="flex items-center justify-between rounded-md px-2 py-1 hover:bg-muted"
              >
                {label}
                <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-h-0 overflow-auto">
        <div className="mx-auto flex max-w-4xl flex-col gap-8 px-8 pt-5 pb-32">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h1 className="text-lg leading-6 font-semibold tracking-tight">Bill of materials</h1>
              <p className="text-muted-foreground">{subtitle(plan.cables.length, bom.noRoute.length)}</p>
            </div>
            <ExportButtons />
          </header>
          <div className="-mt-4 flex flex-col gap-3">
            <TotalsStrip bom={bom} />
            <NoRouteBanner bom={bom} />
          </div>
          <section>
            <SectionTitle id="bom-cables" title="Cable" meta="click a type for its pieces and conductors" />
            <CablesTable bom={bom} onSegment={(no) => bomStore.getState().setSegment(no)} />
          </section>
          <section>
            <SectionTitle id="bom-conduit" title="Conduit" meta="metres per diameter, from the Segments below" />
            <ConduitTable bom={bom} />
          </section>
          <section>
            <SectionTitle id="bom-devices" title="Boxes and devices" />
            <PartsTable groups={devices} cols={2} />
          </section>
          <section>
            <SectionTitle id="bom-joints" title="Joints" right={<JointsSwitch />} />
            <JointsBlock bom={bom} />
          </section>
          <section>
            <SectionTitle id="bom-protection" title="Protection" meta="from the Circuits page" />
            <PartsTable groups={protection} cols={2} />
          </section>
          <section>
            <SectionTitle id="bom-drills" title="Drill points" meta="drill Ø = conduit outer Ø + 10 mm" />
            <DrillsTable bom={bom} />
          </section>
          <section>
            <SectionTitle id="bom-segments" title="Segments" meta="where the same cables lie together · click a row" />
            <SegmentsTable
              bom={bom}
              selected={selected}
              onSelect={(no) => bomStore.getState().setSegment(no)}
              action={(s) => <ShowOnPlanButton bom={bom} no={s.no} />}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

/* ---------- B: BOM tab, plan + lists ---------- */

type BTab = "segments" | "buy" | "pieces" | "joints";

export function BomPageB() {
  const bom = useBom();
  const plan = useSession((s) => s.plan);
  const selected = useBomUi((s) => s.segment);
  const hover = useBomUi((s) => s.hoverSegment);
  const [tab, setTab] = useState<BTab>("segments");
  const [layer, setLayer] = useState<SketchLayer>("attic");
  const [piece, setPiece] = useState<Piece | null>(null);
  if (bom === null || plan === null) return null;
  const level = [...plan.levels].sort((a, b) => a.elevationMm - b.elevationMm)[0]!;
  const select = (no: string | null) => {
    bomStore.getState().setSegment(no);
    const s = no === null ? undefined : bom.segmentByNo.get(no);
    if (s) setLayer(s.kind === "attic" ? "attic" : "rooms");
  };
  const highlight = piece ? new Set(piece.segments) : undefined;
  const counts = {
    attic: bom.segments.filter((s) => s.kind === "attic").length,
    rooms: bom.segments.filter((s) => s.kind !== "attic").length,
  };
  const sel = selected === null ? undefined : bom.segmentByNo.get(selected);
  const tabs: [BTab, string][] = [
    ["segments", `Segments ${bom.segments.length}`],
    ["buy", "Shopping list"],
    ["pieces", `Cable pieces ${bom.pieces.length}`],
    ["joints", "Joints"],
  ];
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_40rem] text-[13px] leading-5">
      <div className="flex min-h-0 min-w-0 flex-col border-r">
        <header className="flex shrink-0 flex-wrap items-center gap-3 px-5 pt-4 pb-2">
          <h1 className="text-lg leading-6 font-semibold tracking-tight">Bill of materials</h1>
          <span className="text-muted-foreground">{level.name}</span>
          <span className="flex-1" />
          <div className="inline-flex rounded-lg bg-muted p-0.5">
            {(["attic", "rooms"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={layer === l}
                onClick={() => setLayer(l)}
                className={cn("h-7 rounded-md px-2.5 text-xs font-medium text-muted-foreground", layer === l && "bg-background text-foreground shadow-xs")}
              >
                {l === "attic" ? `Attic runs ${counts.attic}` : `Runs in rooms ${counts.rooms}`}
              </button>
            ))}
          </div>
        </header>
        <div className="relative min-h-0 flex-1 px-5 pb-16">
          <PlanSketch
            bom={bom}
            levelId={level.id}
            layer={layer}
            selected={selected}
            hover={hover}
            highlight={highlight}
            onSelect={(no) => {
              select(no);
              setTab("segments");
            }}
            onHover={(no) => bomStore.getState().setHoverSegment(no)}
          />
          {sel && (
            <div className="absolute top-2 left-7 flex max-w-md items-center gap-2 rounded-lg border bg-popover px-3 py-1.5 shadow-sm">
              <span className="font-mono text-xs font-semibold">{sel.no}</span>
              <span className="min-w-0 truncate">{sel.place}</span>
              <Button size="xs" variant="outline" onClick={() => showSegmentOnPlan(bom, sel.no)}>
                Show on plan
              </Button>
            </div>
          )}
          <p className="absolute bottom-16 left-7 text-xs text-muted-foreground">
            Dots are vertical runs (Drops, Device stubs). Click a run to find its row.
          </p>
        </div>
      </div>
      <div className="flex min-h-0 flex-col">
        <div className="flex shrink-0 flex-col gap-3 px-4 pt-4 pb-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{subtitle(plan.cables.length, bom.noRoute.length)}</p>
            <ExportButtons />
          </div>
          <TotalsStrip bom={bom} compact />
          <NoRouteBanner bom={bom} />
        </div>
        <div className="flex shrink-0 items-center gap-1 border-b px-3">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn(
                "-mb-px h-9 border-b-2 border-transparent px-2.5 text-[13px] font-medium text-muted-foreground",
                tab === k && "border-foreground text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-3 pt-1 pb-24">
          {tab === "segments" && (
            <SegmentsTable
              bom={bom}
              dense
              selected={selected}
              onSelect={select}
              onHover={(no) => bomStore.getState().setHoverSegment(no)}
              highlight={highlight}
              action={(s) => <ShowOnPlanButton bom={bom} no={s.no} />}
            />
          )}
          {tab === "buy" && (
            <div className="flex flex-col gap-6 px-1 pt-3">
              <section>
                <SectionTitle title="Cable" />
                <CablesTable bom={bom} onSegment={select} />
              </section>
              <section>
                <SectionTitle title="Conduit" />
                <ConduitTable bom={bom} />
              </section>
              <section>
                <SectionTitle title="Parts" />
                <PartsTable groups={bom.parts} />
              </section>
              <section>
                <SectionTitle title="Drill points" />
                <DrillsTable bom={bom} />
              </section>
            </div>
          )}
          {tab === "pieces" && (
            <div className="px-1 pt-2">
              <p className="pb-2 text-xs text-muted-foreground">Hover a piece to see its Segments on the plan.</p>
              <PiecesTable pieces={bom.pieces} showType onHover={setPiece} onSegment={select} />
            </div>
          )}
          {tab === "joints" && (
            <div className="flex flex-col gap-3 px-1 pt-3">
              <JointsSwitch />
              <JointsBlock bom={bom} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- C: BOM panel over the Plan ---------- */

export function BomButton() {
  const variant = useBomUi((s) => s.variant);
  const open = useBomUi((s) => s.panelOpen);
  const bom = useBom();
  if (variant !== "C" || bom === null) return null;
  return (
    <Button variant={open ? "secondary" : "ghost"} className="gap-1.5" onClick={() => bomStore.getState().setPanelOpen(!open)}>
      <HugeiconsIcon icon={Invoice01Icon} strokeWidth={2} />
      BOM
      <span className="rounded-full bg-muted px-1.5 text-xs leading-5 font-medium tabular-nums">{bom.totals.cableM} m</span>
    </Button>
  );
}

function Fold({ title, meta, children, defaultOpen = false, right }: { title: string; meta?: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b">
      <div className="flex items-center gap-2 px-4">
        <button type="button" className="flex h-10 flex-1 items-center gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className={cn("text-muted-foreground transition-transform", !open && "-rotate-90")}>▾</span>
          <span className="text-[13px] font-semibold">{title}</span>
          {meta && <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>}
        </button>
        {open && right}
      </div>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

export function BomPanelC() {
  const variant = useBomUi((s) => s.variant);
  const open = useBomUi((s) => s.panelOpen);
  const selected = useBomUi((s) => s.segment);
  const tab = useLayout((s) => s.tab);
  const bom = useBom();
  if (variant !== "C" || bom === null) return null;
  return (
    <Drawer
      open={open}
      onOpenChange={(next, details) => {
        if (next || details.reason === "close-press" || details.reason === "swipe") bomStore.getState().setPanelOpen(next);
      }}
      modal={false}
      disablePointerDismissal
      swipeDirection="right"
    >
      <DrawerContent
        initialFocus={false}
        finalFocus={false}
        className="top-(--bar-h)! bottom-(--status-h)! w-[36rem]! max-w-none! rounded-none border-0 border-l border-border shadow-lg [--drawer-inset:0px] dark:border-border"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-b pr-1 pl-4">
          <DrawerTitle className="text-sm font-semibold">Bill of materials</DrawerTitle>
          <span className="flex-1" />
          <ExportButtons />
          <DrawerClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          </DrawerClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto text-[13px] leading-5">
          <div className="flex flex-col gap-3 border-b px-4 py-3">
            <TotalsStrip bom={bom} compact />
            <NoRouteBanner bom={bom} />
            {tab !== "plan" && <p className="text-xs text-muted-foreground">Open the Plan tab to see Segments light up as you hover them.</p>}
          </div>
          <Fold title="Cable" meta={`${bom.totals.cableM} m`} defaultOpen>
            <CablesTable bom={bom} onSegment={(no) => lightSegment(bom, no)} />
          </Fold>
          <Fold title="Conduit" meta={`${bom.totals.conduitM} m`}>
            <ConduitTable bom={bom} />
          </Fold>
          <Fold title="Parts" meta={`${bom.totals.boxes} boxes`}>
            <PartsTable groups={bom.parts.filter((g) => g.title !== "Joints")} />
          </Fold>
          <Fold title="Joints" meta={`${bom.totals.wagos} Wagos`} right={<JointsSwitch />}>
            <JointsBlock bom={bom} />
          </Fold>
          <Fold title="Drill points" meta={String(bom.totals.drills)}>
            <DrillsTable bom={bom} />
          </Fold>
          <Fold title="Segments" meta={`${bom.totals.segments} · hover to light the run on the plan`} defaultOpen>
            <SegmentsTable
              bom={bom}
              dense
              selected={selected}
              onSelect={(no) => lightSegment(bom, no)}
              onHover={(no) => {
                bomStore.getState().setHoverSegment(no);
                if (no !== null && layoutStore.getState().tab === "plan") {
                  /* the hover draws on the plan through ProtoBomHighlight */
                }
              }}
            />
          </Fold>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
