import {
  boardProtection,
  circuitLoads,
  meterLoads,
  rcdRules,
  type MeterBoard,
  type MeterId,
  type Plan,
} from "@wirepath/engine";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { BOARD_NOTE_RULES } from "../warnings/registry.ts";
import type { WarningEntry } from "../warnings/types.ts";
import { startCircuitDrag, useCircuitDrop, type BoardTarget } from "./boardDrop.ts";
import { warningsOn, WarningNote } from "./CircuitCard.tsx";
import { circuitColors } from "./colors.ts";
import { formatLoad } from "./numbers.ts";
import { PhaseBars } from "./ProtectionPanels.tsx";
import { formatBreaker, formatPhase, formatRcdSpec, meterName } from "./protection.ts";

/*
 * The board strip on top of the Circuits page (PRD #256 story 35, layout C of prototype #233): per
 * Meter, its name (a click shows it in the Inspector), main fuse and phase bars, then the head end
 * (main switch, SPD) and each RCD (and RCBO / No RCD when used) as a bracket of Circuit chips:
 * code, MCB, phase and kW. A chip clicks to pick its Circuit, and drags to another bracket or Meter,
 * which moves the Circuit and Locks its RCD or Meter (boardDrop.ts).
 */

function StripChip({
  plan,
  circuitId,
  entries,
  picked,
  onPick,
}: {
  plan: Plan;
  circuitId: string;
  entries: readonly WarningEntry[];
  picked: boolean;
  onPick: () => void;
}) {
  const circuit = plan.circuits.find((c) => c.id === circuitId)!;
  const warned = warningsOn(circuit, entries).length > 0;
  const loadW = circuitLoads(plan).get(circuitId)?.assessedLoadW ?? 0;
  return (
    <button
      type="button"
      draggable
      data-strip-chip={circuitId}
      aria-label={t("protection.stripChip", { circuit: circuit.label })}
      aria-pressed={picked}
      onDragStart={(e) => startCircuitDrag(e, circuitId)}
      onClick={onPick}
      className={cn(
        "flex w-[76px] shrink-0 cursor-grab flex-col items-start gap-0.5 rounded-md border bg-background px-1.5 py-1 text-left text-[11px] leading-4 shadow-xs hover:border-foreground/30 active:cursor-grabbing",
        picked && "border-foreground/70 ring-1 ring-foreground/70",
      )}
    >
      <span className="flex w-full items-center gap-1 font-semibold">
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: circuitColors(plan).get(circuitId) }}
        />
        {circuit.label}
        {warned && (
          <HugeiconsIcon
            icon={Alert02Icon}
            strokeWidth={2}
            className="ml-auto size-3 shrink-0 text-warning"
          />
        )}
      </span>
      <span className="font-medium text-foreground/80 tabular-nums">{formatBreaker(circuit.breaker)}</span>
      <span className="text-muted-foreground tabular-nums">
        {formatPhase(circuit.phase)} · {formatLoad(loadW)}
      </span>
    </button>
  );
}

/** A dashed bracket of chips: an RCD, RCBO or No RCD (red). A drop target where it has one. */
function Bracket({
  title,
  meta,
  tone,
  target,
  empty,
  children,
}: {
  title: string;
  meta: string;
  tone?: "safety";
  target?: BoardTarget;
  empty: boolean;
  children: ReactNode;
}) {
  const drop = useCircuitDrop(target);
  return (
    <div
      {...drop.props}
      role="group"
      aria-label={title}
      className={cn(
        "flex flex-col gap-1.5 rounded-lg border border-dashed border-foreground/20 p-1.5",
        tone === "safety" && "border-destructive/50 bg-destructive/5",
        drop.over && "border-solid border-primary bg-primary/5",
      )}
    >
      <div className="flex items-baseline gap-2 px-0.5 text-[11px] leading-4">
        <span className={cn("font-semibold", tone === "safety" && "text-destructive")}>{title}</span>
        <span className="text-muted-foreground">{meta}</span>
      </div>
      <div className="flex min-h-[54px] flex-wrap gap-1">
        {children}
        {empty && (
          <span className="self-center px-2 text-xs text-muted-foreground/70 italic">
            {t("protection.dropHere")}
          </span>
        )}
      </div>
    </div>
  );
}

/** A head-end module: the main switch or the SPD. */
function Module({ title, meta }: { title: string; meta: string }) {
  return (
    <div className="flex w-[76px] shrink-0 flex-col justify-end rounded-md bg-muted px-1.5 py-1 text-[11px] leading-4">
      <span className="font-semibold">{title}</span>
      <span className="text-muted-foreground">{meta}</span>
    </div>
  );
}

/** One Meter's strip: a drop target that moves a Circuit onto the Meter. */
function MeterStrip({
  plan,
  board,
  entries,
  pickedCircuit,
  pickedMeter,
  onPickCircuit,
  onPickMeter,
}: {
  plan: Plan;
  board: MeterBoard;
  entries: readonly WarningEntry[];
  pickedCircuit: string | null;
  pickedMeter: boolean;
  onPickCircuit: (id: string) => void;
  onPickMeter: () => void;
}) {
  const meterId = board.meter.id;
  const drop = useCircuitDrop({ kind: "meter", meterId });
  const load = meterLoads(plan).get(meterId)!;
  const { maxCircuits } = rcdRules(plan);
  const name = t("protection.meterTitle", { meter: meterName(meterId) });
  // Board notes (PRD #256 story 66): this Meter's balance, main fuse and RCD Warnings.
  const notes = entries.filter(
    (e) => BOARD_NOTE_RULES.has(e.warning.ruleId) && e.warning.objectIds[0] === meterId,
  );
  const chips = (ids: readonly string[]) =>
    ids.map((id) => (
      <StripChip
        key={id}
        plan={plan}
        circuitId={id}
        entries={entries}
        picked={pickedCircuit === id}
        onPick={() => onPickCircuit(id)}
      />
    ));
  return (
    <section
      {...drop.props}
      aria-label={t("protection.strip", { meter: name })}
      className={cn("rounded-xl border bg-muted/20 p-3", drop.over && "ring-2 ring-primary")}
    >
      <header className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          aria-label={t("protection.meterHead", { meter: meterName(meterId) })}
          aria-pressed={pickedMeter}
          className={cn(
            "text-sm font-semibold hover:underline focus-visible:underline focus-visible:outline-none",
            pickedMeter && "underline",
          )}
          onClick={onPickMeter}
        >
          {name}
        </button>
        <span className="text-xs text-muted-foreground">
          {t(board.meter.phases === 3 ? "protection.mainFuse3" : "protection.mainFuse1", {
            fuse: board.meter.mainFuseA,
          })}
        </span>
        <div className="ml-auto w-64 max-w-full">
          <PhaseBars currents={load.phaseCurrentA} fuseA={load.mainFuseA} />
        </div>
      </header>
      <div className="flex flex-wrap items-stretch gap-2">
        <div className="flex items-end gap-1">
          <Module
            title={t("protection.mainSwitchShort")}
            meta={t("protection.mainSwitchSpec", {
              rating: board.mainSwitch.ratingA,
              poles: board.mainSwitch.poles,
            })}
          />
          <Module title={t("protection.spd")} meta={t("protection.spdSpec", { poles: board.spd.poles })} />
        </div>
        {board.rcds.map((r) => (
          <Bracket
            key={r.group.id}
            title={r.group.name}
            meta={t("protection.rcdMeta", {
              spec: formatRcdSpec(r.group.ratingA, r.poles),
              count: r.circuitIds.length,
              max: maxCircuits,
            })}
            target={{ kind: "rcd", groupId: r.group.id }}
            empty={r.circuitIds.length === 0}
          >
            {chips(r.circuitIds)}
          </Bracket>
        ))}
        {(board.rcbo.length > 0 || plan.ruleSet.rcboPerCircuit) && (
          <Bracket
            title={t("protection.rcbo")}
            meta={t("protection.rcboMeta")}
            target={{ kind: "rcbo", meterId }}
            empty={board.rcbo.length === 0}
          >
            {chips(board.rcbo)}
          </Bracket>
        )}
        {board.noRcd.length > 0 && (
          <Bracket title={t("protection.noRcd")} meta={t("protection.noRcdMeta")} tone="safety" empty={false}>
            {chips(board.noRcd)}
          </Bracket>
        )}
      </div>
      {notes.length > 0 && (
        <section aria-label={t("protection.boardNotes", { meter: name })} className="mt-2 max-w-xl">
          <WarningNote entries={notes} />
        </section>
      )}
    </section>
  );
}

/** The board strip: one section per Meter, in the Plan's Meter order. */
export function BoardStrip({
  plan,
  entries,
  pickedCircuit,
  pickedMeter,
  onPickCircuit,
  onPickMeter,
}: {
  plan: Plan;
  entries: readonly WarningEntry[];
  pickedCircuit: string | null;
  pickedMeter: MeterId | null;
  onPickCircuit: (id: string) => void;
  onPickMeter: (meterId: MeterId) => void;
}) {
  return (
    <div aria-label={t("protection.board")} role="region" className="flex flex-col gap-2 px-6 pb-4">
      {boardProtection(plan).map((board) => (
        <MeterStrip
          key={board.meter.id}
          plan={plan}
          board={board}
          entries={entries}
          pickedCircuit={pickedCircuit}
          pickedMeter={pickedMeter === board.meter.id}
          onPickCircuit={onPickCircuit}
          onPickMeter={() => onPickMeter(board.meter.id)}
        />
      ))}
    </div>
  );
}
