// PROTOTYPE (throwaway, branch prototype/circuits-protection, ticket #233): three ways to show
// Meters, RCD groups and each Circuit's protection on the Circuit diagram (?board=A|B|C).
//   A  Board tree        Meter > RCD > Circuit > boxes, one outline; drag a Circuit row onto an RCD or Meter.
//   B  RCD bands         a board strip on top (main switch, SPD, RCD brackets of Circuit chips), the tree below.
//   C  Protection table  per Meter, a table grouped by RCD; a row opens to its boxes.
import type { Plan } from "@wirepath/engine";
import { ArrowDown01Icon, ArrowRight01Icon, ShieldEnergyIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { circuitColors } from "../circuits/colors.ts";
import type { DiagramTree, TreeCircuit } from "../diagram/tree.ts";
import { BoxGlyph } from "../diagram/parts.tsx";
import {
  fmtKw,
  fmtMcb,
  fmtPhase,
  METERS,
  protoStore,
  rcdName,
  useProto,
  type CircuitProtection,
  type Protection,
  type Rcd,
} from "./model.ts";
import {
  CircuitPanel,
  dropTone,
  fmtDrop,
  fmtLen,
  McbChip,
  MeterPanel,
  PhaseBars,
  PhaseChip,
  RcdBomSwitch,
  RcdChip,
  SeverityIcon,
  useProtection,
  warningsFor,
} from "./ui.tsx";

export const PROTO_CIRCUIT_DRAG = "application/x-proto-circuit";

export type ProtoSelection = { kind: "circuit"; circuitId: string } | { kind: "meter"; meterId: string };

interface RenderOpts {
  last: boolean;
  right?: ReactNode;
  open?: boolean;
  hideHeader?: boolean;
}

/** What dropping a Circuit on a target does. */
export type Target = { rcd: Rcd } | { meterId: string } | { rcbo: true };

export function dropCircuit(circuitId: string, t: Target) {
  const s = protoStore.getState();
  if ("rcd" in t) {
    s.set("meter", circuitId, t.rcd.meterId);
    s.set("rcd", circuitId, t.rcd.id);
  } else if ("meterId" in t) {
    s.unlock(circuitId, "rcd");
    s.set("meter", circuitId, t.meterId);
  } else s.set("rcd", circuitId, null);
}

export function useDrop(t: Target) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (!Array.from(e.dataTransfer.types).includes(PROTO_CIRCUIT_DRAG)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        setOver(false);
        const id = e.dataTransfer.getData(PROTO_CIRCUIT_DRAG);
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        dropCircuit(id, t);
      },
    },
  };
}

export function ProtoDiagram(props: {
  plan: Plan;
  tree: DiagramTree;
  protoSel: ProtoSelection | null;
  onProtoSel: (s: ProtoSelection | null) => void;
  isOpen: (c: TreeCircuit) => boolean;
  renderCircuit: (c: TreeCircuit, o: RenderOpts) => ReactNode;
}) {
  const variant = useProto((s) => s.variant);
  const p = useProtection();
  if (p === null) return null;
  return (
    <>
      <div className="flex items-center gap-3 px-6 pb-2">
        <RcdBomSwitch />
        <span className="text-xs text-muted-foreground">Drag a Circuit onto an RCD or a Meter to move it.</span>
      </div>
      {variant === "A" && <TreeVariant {...props} p={p} />}
      {variant === "B" && <BandsVariant {...props} p={p} />}
      {variant === "C" && <TableVariant {...props} p={p} />}
    </>
  );
}

type VariantProps = Parameters<typeof ProtoDiagram>[0] & { p: Protection };

/** Circuits of the tree in a Protection group, in tree order. */
const circuitsIn = (tree: DiagramTree, ids: readonly string[]) =>
  tree.circuits.filter((c) => ids.includes(c.circuit.id));

/** Each Meter's groups: its RCDs, then RCBO and No RCD when used. */
export function groupsOf(p: Protection, meterId: string) {
  const on = p.circuits.filter((c) => c.meterId === meterId);
  const groups: { key: string; rcd?: Rcd; title: string; meta: string; ids: string[]; tone?: "red" }[] = [];
  for (const r of p.rcds.filter((r) => r.meterId === meterId)) {
    const ids = on.filter((c) => c.rcdId === r.id).map((c) => c.circuitId);
    groups.push({ key: r.id, rcd: r, title: r.label, meta: `${r.ratingA} A ${r.poles}P · 30 mA type A · ${ids.length} / 6`, ids });
  }
  const rcbo = on.filter((c) => c.rcdId === null).map((c) => c.circuitId);
  if (rcbo.length) groups.push({ key: "rcbo", title: "RCBO", meta: "each Circuit its own 30 mA RCBO", ids: rcbo });
  const none = on.filter((c) => c.rcdId === "none").map((c) => c.circuitId);
  if (none.length) groups.push({ key: "none", title: "No RCD", meta: "no 30 mA protection", ids: none, tone: "red" });
  return groups;
}

export function MiniRight({ c, p }: { c: CircuitProtection; p: Protection }) {
  const ws = warningsFor(p, c.circuitId);
  return (
    <span className="flex items-center gap-1.5 text-xs">
      {ws.length > 0 && <SeverityIcon severity={ws.some((w) => w.severity === "safety") ? "safety" : "warning"} />}
      <McbChip c={c} />
      <PhaseChip c={c} />
      <span className={cn("w-[68px] text-right tabular-nums", dropTone(c.dropPct))}>{fmtDrop(c.dropPct)}</span>
    </span>
  );
}

/* ---------- A: Board tree ---------- */

function MeterHeader({ meterId, p, picked, onPick, open, onToggle }: { meterId: string; p: Protection; picked: boolean; onPick: () => void; open: boolean; onToggle: () => void }) {
  const m = METERS.find((x) => x.id === meterId)!;
  const drop = useDrop({ meterId });
  const load = p.phaseLoadA[m.id] ?? [0, 0, 0];
  return (
    <div
      {...drop.props}
      onClick={onPick}
      className={cn(
        "flex min-h-9 cursor-pointer items-center rounded-lg pr-3 hover:bg-muted/40",
        picked && "bg-muted hover:bg-muted",
        drop.over && "ring-2 ring-primary",
      )}
    >
      <span className="w-6 shrink-0" />
      <button
        type="button"
        className="grid h-8 w-5 place-items-center text-muted-foreground"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
      >
        <HugeiconsIcon icon={open ? ArrowDown01Icon : ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
      </button>
      <BoxGlyph solid className="mr-2 ml-0.5 text-foreground" />
      <span className="font-semibold">{m.name}</span>
      <span className="ml-3 text-xs text-muted-foreground">
        Main switch 40 A · SPD · main fuse {m.mainFuseA} A
      </span>
      <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
        {(m.phases === 3 ? [0, 1, 2] : [0]).map((i) => (
          <span key={i} className={cn(load[i]! > m.mainFuseA && "font-semibold text-destructive")}>
            L{i + 1} {load[i]!.toFixed(1)} A
          </span>
        ))}
      </span>
    </div>
  );
}

function GroupHeader({ g, meterId, guide }: { g: ReturnType<typeof groupsOf>[number]; meterId: string; guide: "line" | "end" }) {
  const drop = useDrop(g.rcd ? { rcd: g.rcd } : g.key === "rcbo" ? { rcbo: true } : { meterId });
  return (
    <div {...drop.props} className={cn("flex min-h-8 items-center rounded-lg pr-3", drop.over && "ring-2 ring-primary")}>
      <span className="w-6 shrink-0" />
      <span className="relative w-5 shrink-0 self-stretch" aria-hidden="true">
        <span className={cn("absolute top-0 left-[9px] w-px bg-foreground/15", guide === "line" ? "bottom-0" : "h-4")} />
      </span>
      <HugeiconsIcon
        icon={ShieldEnergyIcon}
        strokeWidth={1.75}
        className={cn("mr-1.5 ml-1 size-4", g.tone === "red" ? "text-destructive" : "text-foreground/70")}
      />
      <span className={cn("font-semibold", g.tone === "red" && "text-destructive")}>{g.title}</span>
      <span className="ml-3 text-xs text-muted-foreground">{g.meta}</span>
      {g.ids.length === 0 && <span className="ml-3 text-xs text-muted-foreground/70 italic">drop a Circuit here</span>}
    </div>
  );
}

function TreeVariant({ tree, p, protoSel, onProtoSel, renderCircuit }: VariantProps) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  return (
    <div className="flex flex-col gap-2">
      {METERS.map((m) => {
        const groups = groupsOf(p, m.id);
        if (groups.length === 0 && m.id !== "main") return null;
        const open = !closed[m.id];
        return (
          <div key={m.id}>
            <MeterHeader
              meterId={m.id}
              p={p}
              picked={protoSel?.kind === "meter" && protoSel.meterId === m.id}
              onPick={() => onProtoSel({ kind: "meter", meterId: m.id })}
              open={open}
              onToggle={() => setClosed((c) => ({ ...c, [m.id]: open }))}
            />
            {open &&
              groups.map((g, gi) => {
                const lastGroup = gi === groups.length - 1;
                const cs = circuitsIn(tree, g.ids);
                return (
                  <div key={g.key}>
                    <GroupHeader g={g} meterId={m.id} guide={lastGroup ? "end" : "line"} />
                    <div className={cn("relative pl-5", !lastGroup && "before:absolute before:top-0 before:bottom-0 before:left-[33px] before:w-px before:bg-foreground/15")}>
                      {cs.map((c, i) =>
                        renderCircuit(c, { last: i === cs.length - 1, right: <MiniRight c={p.byId.get(c.circuit.id)!} p={p} /> }),
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- B: Board strip on top, tree below ---------- */

export function StripChip({ plan, c, p, picked, onPick }: { plan: Plan; c: CircuitProtection; p: Protection; picked: boolean; onPick: () => void }) {
  const ws = warningsFor(p, c.circuitId);
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(PROTO_CIRCUIT_DRAG, c.circuitId);
      }}
      onClick={onPick}
      className={cn(
        "flex w-[74px] shrink-0 cursor-grab flex-col items-start gap-0.5 rounded-md border bg-background px-1.5 py-1 text-left text-[11px] leading-4 shadow-xs hover:border-foreground/30 active:cursor-grabbing",
        picked && "border-primary ring-1 ring-primary",
        ws.some((w) => w.severity === "safety") && "border-destructive/60",
      )}
    >
      <span className="flex w-full items-center gap-1 font-semibold">
        <span className="size-1.5 rounded-full" style={{ backgroundColor: circuitColors(plan).get(c.circuitId) }} />
        {c.label}
        {ws.length > 0 && (
          <SeverityIcon severity={ws.some((w) => w.severity === "safety") ? "safety" : "warning"} className="ml-auto size-3" />
        )}
      </span>
      <span className="font-medium text-foreground/80 tabular-nums">{fmtMcb(c.mcb)}</span>
      <span className="text-muted-foreground tabular-nums">
        {fmtPhase(c.phase)} · {fmtKw(c.loadW)}
      </span>
    </button>
  );
}

export function Bracket({ g, meterId, children }: { g: ReturnType<typeof groupsOf>[number]; meterId: string; children: ReactNode }) {
  const drop = useDrop(g.rcd ? { rcd: g.rcd } : g.key === "rcbo" ? { rcbo: true } : { meterId });
  return (
    <div
      {...drop.props}
      className={cn(
        "flex flex-col gap-1.5 rounded-lg border border-dashed border-foreground/20 p-1.5",
        g.tone === "red" && "border-destructive/50 bg-destructive/5",
        drop.over && "border-solid border-primary bg-primary/5",
      )}
    >
      <div className="flex items-baseline gap-2 px-0.5 text-[11px] leading-4">
        <span className={cn("font-semibold", g.tone === "red" && "text-destructive")}>{g.title}</span>
        <span className="text-muted-foreground">{g.meta}</span>
      </div>
      <div className="flex min-h-[54px] flex-wrap gap-1">
        {children}
        {g.ids.length === 0 && <span className="self-center px-2 text-xs text-muted-foreground/70 italic">drop here</span>}
      </div>
    </div>
  );
}

export function Module({ title, meta }: { title: string; meta: string }) {
  return (
    <div className="flex w-[70px] shrink-0 flex-col justify-end rounded-md bg-muted px-1.5 py-1 text-[11px] leading-4">
      <span className="font-semibold">{title}</span>
      <span className="text-muted-foreground">{meta}</span>
    </div>
  );
}

function BandsVariant({ plan, tree, p, protoSel, onProtoSel, renderCircuit }: VariantProps) {
  const pickedId = protoSel?.kind === "circuit" ? protoSel.circuitId : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 px-6">
        {METERS.map((m) => {
          const groups = groupsOf(p, m.id);
          if (groups.length === 0 && m.id !== "main") return null;
          return (
            <DropSection key={m.id} meterId={m.id}>
              <header className="mb-2 flex items-center gap-3">
                <button
                  type="button"
                  className={cn("text-sm font-semibold hover:underline", protoSel?.kind === "meter" && protoSel.meterId === m.id && "underline")}
                  onClick={() => onProtoSel({ kind: "meter", meterId: m.id })}
                >
                  {m.name}
                </button>
                <span className="text-xs text-muted-foreground">main fuse {m.mainFuseA} A</span>
                <div className="ml-auto w-56">
                  <PhaseBars load={p.phaseLoadA[m.id] ?? [0, 0, 0]} fuse={m.mainFuseA} phases={m.phases} />
                </div>
              </header>
              <div className="flex flex-wrap items-stretch gap-2">
                <div className="flex flex-col justify-end gap-1">
                  <div className="flex gap-1">
                    <Module title="Main sw." meta={m.phases === 3 ? "40 A 3P+N" : "40 A 1P+N"} />
                    <Module title="SPD" meta="T1+2" />
                  </div>
                </div>
                {groups.map((g) => (
                  <Bracket key={g.key} g={g} meterId={m.id}>
                    {g.ids.map((id) => (
                      <StripChip
                        key={id}
                        plan={plan}
                        c={p.byId.get(id)!}
                        p={p}
                        picked={pickedId === id}
                        onPick={() => {
                          onProtoSel({ kind: "circuit", circuitId: id });
                          document.getElementById(`proto-c-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                        }}
                      />
                    ))}
                  </Bracket>
                ))}
              </div>
            </DropSection>
          );
        })}
      </div>
      <div>
        <div className="flex min-h-8 items-center pr-2 pl-6">
          <BoxGlyph solid className="mr-2 text-foreground" />
          <span className="font-semibold">Wiring</span>
          <span className="ml-3 text-xs text-muted-foreground">each Circuit's boxes, in board order</span>
        </div>
        {tree.circuits.map((c, i) => {
          const cp = p.byId.get(c.circuit.id)!;
          return (
            <div key={c.circuit.id} id={`proto-c-${c.circuit.id}`}>
              {renderCircuit(c, {
                last: i === tree.circuits.length - 1,
                right: (
                  <span className="flex items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">{rcdName(p, cp.rcdId)}</span>
                    <MiniRight c={cp} p={p} />
                  </span>
                ),
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A Meter's section of the board strip: dropping a Circuit on it moves the Circuit to that Meter. */
export function DropSection({ meterId, children }: { meterId: string; children: ReactNode }) {
  const drop = useDrop({ meterId });
  return (
    <section {...drop.props} className={cn("rounded-xl border bg-muted/20 p-3", drop.over && "ring-2 ring-primary")}>
      {children}
    </section>
  );
}

/* ---------- C: Protection table ---------- */

function TableVariant({ plan, tree, p, protoSel, onProtoSel, isOpen, renderCircuit }: VariantProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const pickedId = protoSel?.kind === "circuit" ? protoSel.circuitId : null;
  const th = "px-2 py-1.5 text-left text-[11px] font-semibold text-muted-foreground";
  void isOpen;
  return (
    <div className="flex flex-col gap-5 px-6">
      {METERS.map((m) => {
        const groups = groupsOf(p, m.id);
        if (groups.length === 0 && m.id !== "main") return null;
        return (
          <section key={m.id}>
            <header className="mb-2 flex items-end gap-3">
              <button
                type="button"
                className="text-sm font-semibold hover:underline"
                onClick={() => onProtoSel({ kind: "meter", meterId: m.id })}
              >
                {m.name}
              </button>
              <span className="text-xs text-muted-foreground">
                Main switch 40 A · SPD · main fuse {m.mainFuseA} A
              </span>
              <div className="ml-auto w-56">
                <PhaseBars load={p.phaseLoadA[m.id] ?? [0, 0, 0]} fuse={m.mainFuseA} phases={m.phases} />
              </div>
            </header>
            <table className="w-full border-separate border-spacing-0 rounded-xl border text-[13px] leading-5">
              <thead>
                <tr className="bg-muted/40">
                  <th className={cn(th, "w-8")} />
                  <th className={th}>Circuit</th>
                  <th className={th}>Breaker</th>
                  <th className={th}>30 mA</th>
                  <th className={th}>Phase</th>
                  <th className={cn(th, "text-right")}>Load</th>
                  <th className={cn(th, "text-right")}>Length</th>
                  <th className={cn(th, "text-right")}>ΔU</th>
                  <th className={cn(th, "text-right")}>Outlets</th>
                  <th className={cn(th, "w-8")} />
                </tr>
              </thead>
              {groups.map((g) => (
                <TableGroup key={g.key} g={g} meterId={m.id}>
                  {circuitsIn(tree, g.ids).map((c) => {
                    const cp = p.byId.get(c.circuit.id)!;
                    const ws = warningsFor(p, c.circuit.id);
                    const rowOpen = open[c.circuit.id] ?? false;
                    return [
                      <tr
                        key={c.circuit.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData(PROTO_CIRCUIT_DRAG, c.circuit.id);
                        }}
                        onClick={() => onProtoSel({ kind: "circuit", circuitId: c.circuit.id })}
                        className={cn("cursor-pointer hover:bg-muted/40 [&>td]:border-t", pickedId === c.circuit.id && "bg-muted hover:bg-muted")}
                      >
                        <td className="px-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="grid size-6 place-items-center text-muted-foreground"
                            onClick={() => setOpen((o) => ({ ...o, [c.circuit.id]: !rowOpen }))}
                            aria-label={rowOpen ? "Hide boxes" : "Show boxes"}
                          >
                            <HugeiconsIcon icon={rowOpen ? ArrowDown01Icon : ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
                          </button>
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="flex items-center gap-2">
                            <span className="inline-flex h-[18px] items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] font-semibold">
                              <span className="size-1.5 rounded-full" style={{ backgroundColor: circuitColors(plan).get(c.circuit.id) }} />
                              {c.circuit.label}
                            </span>
                            <span className="truncate font-medium">{c.summary.name}</span>
                          </span>
                        </td>
                        <td className="px-2" onClick={(e) => e.stopPropagation()}>
                          <McbChip c={cp} />
                        </td>
                        <td className="px-2" onClick={(e) => e.stopPropagation()}>
                          <RcdChip c={cp} p={p} />
                        </td>
                        <td className="px-2" onClick={(e) => e.stopPropagation()}>
                          <PhaseChip c={cp} />
                        </td>
                        <td className="px-2 text-right tabular-nums">{fmtKw(cp.loadW)}</td>
                        <td className="px-2 text-right text-muted-foreground tabular-nums">{fmtLen(cp.lengthM)}</td>
                        <td className={cn("px-2 text-right tabular-nums", dropTone(cp.dropPct))}>
                          {cp.dropPct === null ? "–" : `${cp.dropPct.toFixed(1)} %`}
                        </td>
                        <td className="px-2 text-right text-muted-foreground tabular-nums">{cp.feeds === "sockets" ? `${cp.outlets} / 6` : "–"}</td>
                        <td className="px-2">
                          {ws.length > 0 && <SeverityIcon severity={ws.some((w) => w.severity === "safety") ? "safety" : "warning"} />}
                        </td>
                      </tr>,
                      rowOpen && (
                        <tr key={`${c.circuit.id}-boxes`}>
                          <td colSpan={10} className="bg-muted/15 pb-2">
                            {renderCircuit(c, { last: true, open: true, hideHeader: true })}
                          </td>
                        </tr>
                      ),
                    ];
                  })}
                </TableGroup>
              ))}
            </table>
          </section>
        );
      })}
    </div>
  );
}

function TableGroup({ g, meterId, children }: { g: ReturnType<typeof groupsOf>[number]; meterId: string; children: ReactNode }) {
  const drop = useDrop(g.rcd ? { rcd: g.rcd } : g.key === "rcbo" ? { rcbo: true } : { meterId });
  return (
    <tbody {...drop.props} className={cn(drop.over && "outline-2 outline-primary")}>
      <tr className="[&>td]:border-t">
        <td colSpan={10} className={cn("bg-muted/25 px-3 py-1 text-xs", g.tone === "red" && "bg-destructive/8")}>
          <span className="flex items-center gap-2">
            <HugeiconsIcon icon={ShieldEnergyIcon} strokeWidth={1.75} className={cn("size-3.5", g.tone === "red" ? "text-destructive" : "text-foreground/70")} />
            <span className={cn("font-semibold", g.tone === "red" && "text-destructive")}>{g.title}</span>
            <span className="text-muted-foreground">{g.meta}</span>
            {g.ids.length === 0 && <span className="text-muted-foreground/70 italic">drop a Circuit here</span>}
          </span>
        </td>
      </tr>
      {children}
    </tbody>
  );
}

/* ---------- Inspector for a Circuit or a Meter ---------- */

export function ProtoInspector({ plan, sel, onClose }: { plan: Plan; sel: ProtoSelection; onClose: () => void }) {
  const p = useProtection();
  void plan;
  if (p === null) return null;
  return (
    <aside aria-label="Inspector" className="flex min-h-0 flex-col overflow-y-auto border-l bg-background">
      {sel.kind === "circuit" && p.byId.get(sel.circuitId) && (
        <CircuitPanel c={p.byId.get(sel.circuitId)!} p={p} onClose={onClose} />
      )}
      {sel.kind === "meter" && <MeterPanel meterId={sel.meterId} p={p} onClose={onClose} />}
    </aside>
  );
}
