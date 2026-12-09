// PROTOTYPE (throwaway, branch prototype/circuits-protection, ticket #233, round 2): one Circuits page
// that merges the Circuits cards and the Circuit diagram, with a docked Inspector and a grouping
// switch (Board: Meter → RCD, or Kind: Lights / Sockets / Appliances). Five layouts (?layout=A..E):
//   A Columns            one column per group, cards stacked (today's Circuits page, regrouped)
//   B List + detail      compact cards on the left, the picked Circuit large in the middle with its wiring
//   C Board strip + grid the board as a strip of RCD brackets on top, a grid of cards below
//   D Outline            one column: group headers, wide cards, each opening its wiring inline
//   E Lanes              one horizontal lane per group, cards side by side
// Every card keeps the drag look: drag a symbol onto another card to move a device, drag a card's
// header onto another group to move the Circuit (Board grouping only).
import type { Plan } from "@wirepath/engine";
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowRight01Icon,
  ArrowTurnBackwardIcon,
  PencilEdit02Icon,
  ShieldEnergyIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { circuitCards, type CircuitCard } from "../circuits/cards.ts";
import { CircuitEditDialog, type CircuitDialogTarget } from "../circuits/CircuitEditDialog.tsx";
import { CircuitCardView, NotOnACircuit, WarningNote } from "../circuits/CircuitsPage.tsx";
import { CircuitBlock } from "../diagram/DiagramPage.tsx";
import { DiagramInspector, type DiagramSelection } from "../diagram/DiagramInspector.tsx";
import { diagramTree, type DiagramTree, type TreeCircuit } from "../diagram/tree.ts";
import { sessionStore, useSession } from "../session/store.ts";
import type { WarningEntry } from "../warnings/types.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { Bracket, DropSection, groupsOf, Module, StripChip, useDrop, type Target } from "./diagram.tsx";
import { METERS, protoStore, useProto, type Grouping, type Protection } from "./model.ts";
import { CircuitPanel, MeterPanel, PhaseBars, RcdBomSwitch, useProtection } from "./ui.tsx";

type Sel = { kind: "circuit"; circuitId: string } | { kind: "meter"; meterId: string } | DiagramSelection;

interface Group {
  key: string;
  title: string;
  meta: string;
  tone?: "red";
  ids: string[];
  target?: Target;
  /** groupsOf's shape, for the board strip's brackets. */
  raw?: ReturnType<typeof groupsOf>[number];
}
interface Section {
  key: string;
  /** Board grouping: the Meter. */
  meterId?: string;
  groups: Group[];
}

function sectionsOf(grouping: Grouping, p: Protection, tree: DiagramTree): Section[] {
  const order = tree.circuits.map((c) => c.circuit.id);
  const sorted = (ids: string[]) => [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  if (grouping === "kind") {
    const of = (f: (feeds: string) => boolean) => sorted(p.circuits.filter((c) => f(c.feeds)).map((c) => c.circuitId));
    const lights = of((f) => f === "lights");
    const sockets = of((f) => f === "sockets");
    const appliances = of((f) => f === "dedicated" || f === "direct");
    return [
      {
        key: "kind",
        groups: [
          { key: "lights", title: "Lights", meta: `${lights.length} circuits`, ids: lights },
          { key: "sockets", title: "Sockets", meta: `${sockets.length} circuits`, ids: sockets },
          { key: "appliances", title: "Appliances", meta: `${appliances.length} circuits`, ids: appliances },
        ],
      },
    ];
  }
  const out: Section[] = [];
  for (const m of METERS) {
    const gs = groupsOf(p, m.id);
    if (gs.length === 0 && m.id !== "main") continue;
    out.push({
      key: m.id,
      meterId: m.id,
      groups: gs.map((g) => ({
        key: g.key,
        title: g.title,
        meta: g.meta,
        tone: g.tone,
        ids: sorted(g.ids),
        target: g.rcd ? { rcd: g.rcd } : g.key === "rcbo" ? { rcbo: true } : { meterId: m.id },
        raw: g,
      })),
    });
  }
  return out;
}

/** A drop target only where the group has one (Kind groups don't: a Circuit's kind is its devices'). */
function useGroupDrop(target: Target | undefined) {
  const drop = useDrop(target ?? { meterId: "__none__" });
  return target === undefined ? { over: false, props: {} } : drop;
}

interface Ctx {
  plan: Plan;
  p: Protection;
  entries: readonly WarningEntry[];
  tree: DiagramTree;
  grouping: Grouping;
  sections: Section[];
  sel: Sel | null;
  setSel: (s: Sel | null) => void;
  card: (id: string, o?: { compact?: boolean; footer?: ReactNode; className?: string }) => ReactNode;
  wiring: (id: string) => ReactNode;
  treeOf: (id: string) => TreeCircuit | undefined;
  notOn: ReactNode;
}

export function CircuitsHub() {
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
  const p = useProtection();
  const layout = useProto((s) => s.variant);
  const grouping = useProto((s) => s.group);
  const [sel, setSel] = useState<Sel | null>(null);
  const [dialog, setDialog] = useState<CircuitDialogTarget | null>(null);
  if (plan === null || p === null) return null;
  const cards = circuitCards(plan);
  const cardById = new Map<string, CircuitCard>(
    [...cards.lights, ...cards.sockets, ...cards.appliances].map((c) => [c.circuit.id, c]),
  );
  const tree = diagramTree(plan);
  const treeOf = (id: string) => tree.circuits.find((c) => c.circuit.id === id);
  const pickedId = sel?.kind === "circuit" || sel?.kind === "box" || sel?.kind === "device" ? sel.circuitId : null;
  const boxSel = sel?.kind === "box" || sel?.kind === "device" ? sel : null;
  const ctx: Ctx = {
    plan,
    p,
    entries,
    tree,
    grouping,
    sections: sectionsOf(grouping, p, tree),
    sel,
    setSel,
    treeOf,
    card: (id, o = {}) => {
      const card = cardById.get(id);
      if (card === undefined) return null;
      return (
        <CircuitCardView
          key={id}
          plan={plan}
          card={card}
          entries={entries}
          onEdit={setDialog}
          picked={pickedId === id}
          onPick={() => setSel({ kind: "circuit", circuitId: id })}
          compact={o.compact}
          footer={o.footer}
          className={o.className}
        />
      );
    },
    wiring: (id) => {
      const c = treeOf(id);
      if (c === undefined) return null;
      return (
        <div className="-mx-4 -mb-2 pt-1 [&_li]:pr-2">
          <CircuitBlock
            plan={plan}
            tree={tree}
            c={c}
            last
            open
            hideHeader
            selection={boxSel}
            onSelect={(s) => setSel(s)}
            onToggle={() => {}}
          />
        </div>
      );
    },
    notOn: <NotOnACircuit rows={cards.notOnCircuit} total={cards.notOnCircuitCount} />,
  };
  const boardWarnings = entries.filter((e) => e.ui?.board === true);
  const total = cardById.size;
  const inlineWiring = layout === "B" || layout === "D";
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_22rem] text-[13px] leading-5">
      <div className="flex min-h-0 min-w-0 flex-col">
        <header className="flex shrink-0 flex-wrap items-end justify-between gap-3 px-6 pt-5 pb-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-lg leading-6 font-semibold tracking-tight">Circuits</h1>
            <p className="text-muted-foreground">
              {total} circuits, suggested from your devices. Drag a symbol to move a device
              {grouping === "board" && <>, drag a card's header to move the Circuit</>}.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <GroupSwitch value={grouping} />
            <RcdBomSwitch />
            {cards.pinnedCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                onClick={() => sessionStore.getState().applyEdit({ type: "clearCircuitPins" })}
              >
                <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={2} />
                Back to suggestions
                <span className="rounded-full bg-muted px-2 text-xs leading-5 font-medium">
                  {cards.pinnedCount} locked
                </span>
              </Button>
            )}
            <Button size="sm" className="gap-1.5" onClick={() => setDialog({ newKind: "sockets" })}>
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
              New circuit
            </Button>
          </div>
        </header>
        {boardWarnings.length > 0 && (
          <div className="px-6 pb-3">
            <WarningNote entries={boardWarnings} className="max-w-xl rounded-xl" />
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          {layout === "A" && <Columns ctx={ctx} />}
          {layout === "B" && <ListDetail ctx={ctx} />}
          {layout === "C" && <StripGrid ctx={ctx} />}
          {layout === "D" && <Outline ctx={ctx} />}
          {layout === "E" && <Lanes ctx={ctx} />}
        </div>
      </div>
      <HubInspector ctx={ctx} showWiring={!inlineWiring} onEditLinks={(id) => setDialog({ circuitId: id, tab: "links" })} onEdit={(id) => setDialog({ circuitId: id })} />
      <CircuitEditDialog target={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

function GroupSwitch({ value }: { value: Grouping }) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      Group by
      <div className="inline-flex rounded-lg bg-muted p-0.5">
        {(["board", "kind"] as const).map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={value === g}
            onClick={() => protoStore.getState().setGroup(g)}
            className={cn(
              "h-7 rounded-md px-2.5 text-xs font-medium text-muted-foreground",
              value === g && "bg-background text-foreground shadow-xs",
            )}
          >
            {g === "board" ? "Board" : "Kind"}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Shared bits ---------- */

function MeterHead({ ctx, meterId, className }: { ctx: Ctx; meterId: string; className?: string }) {
  const m = METERS.find((x) => x.id === meterId)!;
  const drop = useDrop({ meterId });
  const picked = ctx.sel?.kind === "meter" && ctx.sel.meterId === meterId;
  return (
    <div
      {...drop.props}
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg", drop.over && "ring-2 ring-primary", className)}
    >
      <button
        type="button"
        className={cn("text-sm font-semibold hover:underline", picked && "underline")}
        onClick={() => ctx.setSel({ kind: "meter", meterId })}
      >
        {m.name}
      </button>
      <span className="text-xs text-muted-foreground">
        Main switch 40 A · SPD · main fuse {m.mainFuseA} A
      </span>
      <div className="ml-auto w-52">
        <PhaseBars load={ctx.p.phaseLoadA[m.id] ?? [0, 0, 0]} fuse={m.mainFuseA} phases={m.phases} />
      </div>
    </div>
  );
}

function GroupTitle({ g, className }: { g: Group; className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-baseline gap-2 text-xs", className)}>
      {g.target && (
        <HugeiconsIcon
          icon={ShieldEnergyIcon}
          strokeWidth={1.75}
          className={cn("size-3.5 shrink-0 self-center", g.tone === "red" ? "text-destructive" : "text-foreground/60")}
        />
      )}
      <h2 className={cn("font-semibold text-foreground/80", g.tone === "red" && "text-destructive")}>{g.title}</h2>
      <span className="truncate text-muted-foreground">{g.meta}</span>
    </div>
  );
}

const EmptyDrop = () => (
  <div className="grid h-16 place-items-center rounded-xl border border-dashed border-foreground/20 text-xs text-muted-foreground/70 italic">
    Drop a Circuit here
  </div>
);

/* ---------- A: Columns ---------- */

function Columns({ ctx }: { ctx: Ctx }) {
  return (
    <div className="flex flex-col gap-5 px-6 pb-6">
      {ctx.sections.map((s) => (
        <section key={s.key} className="flex flex-col gap-3">
          {s.meterId && <MeterHead ctx={ctx} meterId={s.meterId} />}
          <div className="flex items-start gap-4 overflow-x-auto pb-1">
            {s.groups.map((g) => (
              <Column key={g.key} ctx={ctx} g={g} />
            ))}
            {s.key !== "night" && ctx.grouping === "kind" && <div className="w-[300px] shrink-0">{ctx.notOn}</div>}
          </div>
        </section>
      ))}
      {ctx.grouping === "board" && <div className="max-w-sm">{ctx.notOn}</div>}
    </div>
  );
}

function Column({ ctx, g }: { ctx: Ctx; g: Group }) {
  const drop = useGroupDrop(g.target);
  return (
    <section
      {...drop.props}
      className={cn(
        "flex w-[300px] shrink-0 flex-col gap-3 rounded-2xl",
        g.target && "bg-muted/30 p-2",
        g.tone === "red" && "bg-destructive/6",
        drop.over && "ring-2 ring-primary",
      )}
    >
      <GroupTitle g={g} className="h-5 px-1" />
      {g.ids.map((id) => ctx.card(id, { compact: ctx.grouping === "kind" && g.key === "appliances" }))}
      {g.ids.length === 0 && <EmptyDrop />}
    </section>
  );
}

/* ---------- B: List + detail ---------- */

function ListDetail({ ctx }: { ctx: Ctx }) {
  const focus =
    ctx.sel && ctx.sel.kind !== "meter" ? ctx.sel.circuitId : (ctx.sections[0]?.groups.find((g) => g.ids.length)?.ids[0] ?? null);
  return (
    <div className="grid min-h-full grid-cols-[340px_minmax(0,1fr)] items-start gap-5 px-6 pb-6">
      <div className="flex flex-col gap-4">
        {ctx.sections.map((s) => (
          <section key={s.key} className="flex flex-col gap-2">
            {s.meterId && (
              <button
                type="button"
                className="self-start text-sm font-semibold hover:underline"
                onClick={() => ctx.setSel({ kind: "meter", meterId: s.meterId! })}
              >
                {METERS.find((m) => m.id === s.meterId)!.name}
              </button>
            )}
            {s.groups.map((g) => (
              <ListGroup key={g.key} ctx={ctx} g={g} focus={focus} />
            ))}
          </section>
        ))}
        {ctx.notOn}
      </div>
      <div className="sticky top-0 flex flex-col gap-3">
        {focus === null ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Pick a Circuit</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          ctx.card(focus, {
            footer: (
              <div className="mt-3 border-t pt-2">
                <h3 className="mb-1 text-xs font-semibold text-foreground/80">Wiring</h3>
                {ctx.wiring(focus)}
              </div>
            ),
            className: "ring-0",
          })
        )}
      </div>
    </div>
  );
}

function ListGroup({ ctx, g, focus }: { ctx: Ctx; g: Group; focus: string | null }) {
  const drop = useGroupDrop(g.target);
  return (
    <div {...drop.props} className={cn("flex flex-col gap-1.5 rounded-xl", drop.over && "ring-2 ring-primary")}>
      <GroupTitle g={g} className="px-1 pt-1" />
      {g.ids.map((id) => ctx.card(id, { compact: true, className: id === focus ? "ring-2 ring-foreground/70" : undefined }))}
      {g.ids.length === 0 && <EmptyDrop />}
    </div>
  );
}

/* ---------- C: Board strip + grid ---------- */

function StripGrid({ ctx }: { ctx: Ctx }) {
  const pickedId = ctx.sel && ctx.sel.kind !== "meter" ? ctx.sel.circuitId : null;
  const board = sectionsOf("board", ctx.p, ctx.tree);
  return (
    <div className="flex flex-col gap-5 px-6 pb-6">
      <div className="flex flex-col gap-2">
        {board.map((s) => (
          <DropSection key={s.key} meterId={s.meterId!}>
            <MeterHead ctx={ctx} meterId={s.meterId!} className="mb-2" />
            <div className="flex flex-wrap items-stretch gap-2">
              <div className="flex items-end gap-1">
                <Module title="Main sw." meta={s.meterId === "main" ? "40 A 3P+N" : "40 A 1P+N"} />
                <Module title="SPD" meta="T1+2" />
              </div>
              {s.groups.map((g) => (
                <Bracket key={g.key} g={g.raw!} meterId={s.meterId!}>
                  {g.ids.map((id) => (
                    <StripChip
                      key={id}
                      plan={ctx.plan}
                      c={ctx.p.byId.get(id)!}
                      p={ctx.p}
                      picked={pickedId === id}
                      onPick={() => {
                        ctx.setSel({ kind: "circuit", circuitId: id });
                        document.getElementById(`hub-card-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                      }}
                    />
                  ))}
                </Bracket>
              ))}
            </div>
          </DropSection>
        ))}
      </div>
      {ctx.sections.map((s) =>
        s.groups.map((g) => (
          <GridGroup key={`${s.key}-${g.key}`} ctx={ctx} g={g} prefix={s.meterId && s.meterId !== "main" ? "Night · " : ""} />
        )),
      )}
      <div className="max-w-sm">{ctx.notOn}</div>
    </div>
  );
}

function GridGroup({ ctx, g, prefix }: { ctx: Ctx; g: Group; prefix: string }) {
  const drop = useGroupDrop(g.target);
  return (
    <section {...drop.props} className={cn("flex flex-col gap-2 rounded-xl", drop.over && "ring-2 ring-primary")}>
      <GroupTitle g={{ ...g, title: prefix + g.title }} className="px-0.5" />
      <div className="columns-[290px] gap-4">
        {g.ids.map((id) => (
          <div key={id} id={`hub-card-${id}`} className="mb-4 break-inside-avoid">
            {ctx.card(id)}
          </div>
        ))}
      </div>
      {g.ids.length === 0 && <EmptyDrop />}
    </section>
  );
}

/* ---------- D: Outline ---------- */

function Outline({ ctx }: { ctx: Ctx }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="flex max-w-[920px] flex-col gap-6 px-6 pb-6">
      {ctx.sections.map((s) => (
        <section key={s.key} className="flex flex-col gap-3">
          {s.meterId && <MeterHead ctx={ctx} meterId={s.meterId} className="border-b pb-2" />}
          {s.groups.map((g) => (
            <OutlineGroup key={g.key} ctx={ctx} g={g} open={open} setOpen={setOpen} />
          ))}
        </section>
      ))}
      <div className="max-w-sm">{ctx.notOn}</div>
    </div>
  );
}

function OutlineGroup({
  ctx,
  g,
  open,
  setOpen,
}: {
  ctx: Ctx;
  g: Group;
  open: Record<string, boolean>;
  setOpen: (f: (o: Record<string, boolean>) => Record<string, boolean>) => void;
}) {
  const drop = useGroupDrop(g.target);
  return (
    <div {...drop.props} className={cn("relative flex flex-col gap-2 rounded-xl pl-5", drop.over && "ring-2 ring-primary")}>
      <span className="absolute top-6 bottom-2 left-[7px] w-px bg-foreground/15" aria-hidden="true" />
      <GroupTitle g={g} className="-ml-5 h-5" />
      {g.ids.map((id) => {
        const c = ctx.treeOf(id);
        const isOpen = open[id] ?? false;
        const boxes = c?.boxes.length ?? 0;
        return ctx.card(id, {
          footer:
            boxes > 0 || (c?.direct.length ?? 0) > 0 ? (
              <div className="mt-2 border-t pt-1.5">
                <button
                  type="button"
                  className="-ml-1 inline-flex h-6 items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => setOpen((o) => ({ ...o, [id]: !isOpen }))}
                >
                  <HugeiconsIcon icon={isOpen ? ArrowDown01Icon : ArrowRight01Icon} strokeWidth={2} className="size-3" />
                  Wiring · {boxes === 0 ? "direct from the board" : `${boxes} ${boxes === 1 ? "box" : "boxes"}`}
                </button>
                {isOpen && ctx.wiring(id)}
              </div>
            ) : undefined,
        });
      })}
      {g.ids.length === 0 && <EmptyDrop />}
    </div>
  );
}

/* ---------- E: Lanes ---------- */

function Lanes({ ctx }: { ctx: Ctx }) {
  return (
    <div className="flex flex-col gap-4 px-6 pb-6">
      {ctx.sections.map((s) => (
        <section key={s.key} className="flex flex-col gap-2">
          {s.meterId && <MeterHead ctx={ctx} meterId={s.meterId} />}
          {s.groups.map((g) => (
            <Lane key={g.key} ctx={ctx} g={g} />
          ))}
        </section>
      ))}
      <div className="max-w-sm">{ctx.notOn}</div>
    </div>
  );
}

function Lane({ ctx, g }: { ctx: Ctx; g: Group }) {
  const drop = useGroupDrop(g.target);
  const load = g.ids.reduce((n, id) => n + (ctx.p.byId.get(id)?.loadW ?? 0), 0);
  return (
    <div
      {...drop.props}
      className={cn(
        "grid grid-cols-[150px_minmax(0,1fr)] rounded-2xl border bg-muted/20",
        g.tone === "red" && "border-destructive/40 bg-destructive/5",
        drop.over && "ring-2 ring-primary",
      )}
    >
      <div className="flex flex-col gap-1 border-r px-3 py-3">
        <GroupTitle g={{ ...g, meta: "" }} />
        <span className="text-xs leading-4 text-muted-foreground">{g.meta}</span>
        <span className="text-xs leading-4 text-muted-foreground tabular-nums">{(load / 1000).toFixed(1)} kW assessed</span>
      </div>
      <div className="flex items-start gap-3 overflow-x-auto p-3">
        {g.ids.map((id) => ctx.card(id, { compact: true, className: "w-[270px] shrink-0" }))}
        {g.ids.length === 0 && <div className="w-[270px]"><EmptyDrop /></div>}
      </div>
    </div>
  );
}

/* ---------- Inspector ---------- */

function HubInspector({
  ctx,
  showWiring,
  onEditLinks,
  onEdit,
}: {
  ctx: Ctx;
  showWiring: boolean;
  onEditLinks: (id: string) => void;
  onEdit: (id: string) => void;
}) {
  const { sel, p } = ctx;
  const close = () => ctx.setSel(null);
  if (sel?.kind === "box" || sel?.kind === "device")
    return (
      <div className="flex min-h-0 flex-col">
        <button
          type="button"
          className="flex h-9 shrink-0 items-center gap-1 border-b border-l px-3 text-left text-xs text-muted-foreground hover:text-foreground"
          onClick={() => ctx.setSel({ kind: "circuit", circuitId: sel.circuitId })}
        >
          ← {ctx.p.byId.get(sel.circuitId)?.label} {ctx.p.byId.get(sel.circuitId)?.name}
        </button>
        <DiagramInspector plan={ctx.plan} tree={ctx.tree} selection={sel} onSelect={(s) => ctx.setSel(s)} onEditLinks={onEditLinks} />
      </div>
    );
  return (
    <aside aria-label="Inspector" className="flex min-h-0 flex-col overflow-y-auto border-l bg-background">
      {sel?.kind === "circuit" && p.byId.get(sel.circuitId) ? (
        <CircuitPanel c={p.byId.get(sel.circuitId)!} p={p} onClose={close}>
          {showWiring && (
            <section className="flex flex-col gap-1 border-b px-4 py-3.5">
              <h3 className="text-xs leading-4 font-semibold text-foreground/80">Wiring</h3>
              <p className="text-xs text-muted-foreground">Pick a box to see its Joints and change the order.</p>
              {ctx.wiring(sel.circuitId)}
            </section>
          )}
          <div className="flex flex-wrap gap-2 px-4 py-3.5">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onEdit(sel.circuitId)}>
              <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={1.75} />
              Edit devices and name
            </Button>
            <Button variant="outline" size="sm" onClick={() => onEditLinks(sel.circuitId)}>
              Switch links
            </Button>
          </div>
        </CircuitPanel>
      ) : sel?.kind === "meter" ? (
        <MeterPanel meterId={sel.meterId} p={p} onClose={close} />
      ) : (
        <Empty className="m-4 flex-none border border-dashed">
          <EmptyHeader>
            <EmptyTitle>Nothing picked</EmptyTitle>
            <EmptyDescription>
              Click a Circuit's header for its protection, load and wiring, a box for its Joints, or a Meter for its phases.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </aside>
  );
}
