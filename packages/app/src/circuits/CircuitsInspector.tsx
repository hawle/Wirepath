import {
  circuitLength,
  circuitLoad,
  loadRules,
  voltageDrop,
  type MeterId,
  type Plan,
} from "@wirepath/engine";
import { ArrowLeft02Icon, Cancel01Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { formatCableMetres } from "../units/length.ts";
import type { WarningEntry } from "../warnings/types.ts";
import type { CircuitDialogTarget } from "./CircuitEditDialog.tsx";
import { count, warningsOn, WarningNote } from "./CircuitCard.tsx";
import { formatAmps, formatLoad, formatHundredths } from "./numbers.ts";
import { MeterPanel, ProtectionSection, Section } from "./ProtectionPanels.tsx";
import { OrderLock, WiringPanel, type WiringSelection } from "./wiring/BoxInspector.tsx";
import type { WiringTree, TreeCircuit } from "./wiring/tree.ts";
import { CircuitWiringList } from "./wiring/Wiring.tsx";

/*
 * The Circuits page's docked Inspector (PRD #256 story 39). A Circuit: its Warnings with their
 * fixes, its assessed load, Outlets x / 6, routed length to the farthest device, its wiring (boxes
 * in order, with the order's padlock), Edit devices and name, and Switch links (both open the
 * Milestone 4 Circuit edit dialog). A box or a device of its wiring: the Milestone 4 diagram's
 * panels, under a line back to the Circuit.
 *
 * The Protection section (Meter, 30 mA, Breaker, Phase, each with a padlock, and Unlock all) sits
 * between the Warnings and Load; a Meter picked on the page shows its phases and its BOM parts
 * (ProtectionPanels.tsx).
 *
 * The Load section closes with the voltage drop and its formula with every number in it (#272).
 */

export type CircuitsSelection =
  { kind: "circuit"; circuitId: string } | { kind: "meter"; meterId: MeterId } | WiringSelection;

export function CircuitsInspector({
  plan,
  tree,
  entries,
  selection,
  onSelect,
  onEdit,
}: {
  plan: Plan;
  tree: WiringTree;
  entries: readonly WarningEntry[];
  selection: CircuitsSelection | null;
  onSelect: (selection: CircuitsSelection | null) => void;
  onEdit: (target: CircuitDialogTarget) => void;
}) {
  const circuit =
    selection === null || selection.kind === "meter"
      ? undefined
      : tree.circuits.find((c) => c.circuit.id === selection.circuitId);
  const close = () => onSelect(null);
  let content: ReactNode = null;
  if (selection?.kind === "meter")
    content = <MeterPanel plan={plan} meterId={selection.meterId} onClose={close} />;
  else if (selection !== null && circuit !== undefined) {
    if (selection.kind === "circuit")
      content = (
        <CircuitPanel
          plan={plan}
          tree={tree}
          c={circuit}
          entries={entries}
          onSelect={onSelect}
          onEdit={onEdit}
          onClose={close}
        />
      );
    // A box gone from the Circuit (an Undo, a re-split) leaves the Inspector empty.
    else if (circuit.boxes.some((b) => b.boxId === selection.boxId)) {
      content = (
        <>
          <button
            type="button"
            className="flex h-9 shrink-0 items-center gap-1.5 border-b px-4 text-left text-xs text-muted-foreground hover:text-foreground"
            onClick={() => onSelect({ kind: "circuit", circuitId: circuit.circuit.id })}
          >
            <HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={1.75} className="size-3.5" />
            {circuit.title}
          </button>
          <WiringPanel
            plan={plan}
            tree={tree}
            selection={selection}
            onSelect={onSelect}
            onEditLinks={(circuitId) => onEdit({ circuitId, tab: "links" })}
            onClose={close}
          />
        </>
      );
    }
  }
  return (
    <aside
      aria-label={t("wiring.inspector")}
      className="flex min-h-0 flex-col overflow-y-auto border-l bg-background"
    >
      {content ?? (
        <Empty className="m-4 flex-none border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("circuits.inspector.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("circuits.inspector.empty")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </aside>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] items-baseline gap-2 text-[13px] leading-5">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">{children}</span>
    </div>
  );
}

const Hint = ({ children }: { children: ReactNode }) => (
  <span className="text-xs text-muted-foreground">{children}</span>
);

function CircuitPanel({
  plan,
  tree,
  c,
  entries,
  onSelect,
  onEdit,
  onClose,
}: {
  plan: Plan;
  tree: WiringTree;
  c: TreeCircuit;
  entries: readonly WarningEntry[];
  onSelect: (selection: CircuitsSelection) => void;
  onEdit: (target: CircuitDialogTarget) => void;
  onClose: () => void;
}) {
  const circuitId = c.circuit.id;
  const load = circuitLoad(plan, circuitId);
  const length = circuitLength(plan, circuitId);
  const drop = voltageDrop(plan, circuitId);
  const warnings = warningsOn(c.circuit, entries);
  const locked = c.circuit.lockedOrder !== undefined;
  const meta = [c.cableName, count(c.boxes.length, "circuits.boxesOne", "circuits.boxes")]
    .filter((p) => p !== undefined)
    .join(" · ");
  return (
    <>
      <header className="flex items-start gap-2.5 border-b px-4 pt-4 pb-3.5">
        <span className="grid h-8 shrink-0 place-items-center rounded-lg bg-muted px-2 text-xs font-semibold tabular-nums">
          {c.circuit.label}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm leading-5 font-semibold">{c.summary.name}</h2>
          <p className="mt-0.5 text-xs leading-4 text-muted-foreground">{meta}</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onClick={onClose}
          aria-label={t("wiring.close")}
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
        </Button>
      </header>
      {warnings.length > 0 && (
        <div className="border-b px-3 py-3">
          <WarningNote entries={warnings} />
        </div>
      )}
      <ProtectionSection plan={plan} circuit={c.circuit} />
      {load !== undefined && (
        <Section title={t("circuits.inspector.load")}>
          <Row label={t("circuits.inspector.assessed")}>
            <span className={cn("tabular-nums", load.overLoad && "font-semibold text-warning-foreground")}>
              {formatLoad(load.assessedLoadW)} ·{" "}
              {formatAmps(load.assessedLoadW, loadRules(plan).voltageV, load.phases)}
            </span>
            <Hint>{t("circuits.inspector.limit", { limit: formatLoad(load.limitW) })}</Hint>
          </Row>
          {load.maxOutlets !== null && (
            <Row label={t("circuits.inspector.outlets")}>
              <span
                className={cn("tabular-nums", load.overOutlets && "font-semibold text-warning-foreground")}
              >
                {t("circuits.inspector.outletsValue", { outlets: load.outlets, max: load.maxOutlets })}
              </span>
            </Row>
          )}
          <Row label={t("circuits.inspector.length")}>
            {length?.farthestMm == null ? (
              <span className="text-muted-foreground">{t("circuits.notRouted")}</span>
            ) : (
              <>
                <span className="tabular-nums">{formatCableMetres(length.farthestMm)}</span>
                <Hint>{t("circuits.inspector.lengthHint")}</Hint>
              </>
            )}
          </Row>
          {drop !== undefined && (
            <Row label={t("circuits.inspector.drop")}>
              {drop.totalPercent === null || drop.lengthMm === null ? (
                <span className="text-muted-foreground">{t("circuits.notRouted")}</span>
              ) : (
                <>
                  <span className={cn("tabular-nums", drop.over && "font-semibold text-warning-foreground")}>
                    {t("circuits.inspector.dropValue", { percent: formatHundredths(drop.totalPercent) })}
                  </span>
                  <Hint>
                    {t("circuits.inspector.limit", {
                      limit: t("units.percent", { value: formatHundredths(drop.limitPercent) }),
                    })}
                  </Hint>
                  <p
                    aria-label={t("circuits.inspector.dropFormula")}
                    className="basis-full pt-1 text-xs leading-4 text-muted-foreground tabular-nums"
                  >
                    {t("circuits.inspector.dropNumbers", {
                      b: drop.b,
                      resistance: formatHundredths(drop.resistanceMohmPerM),
                      length: formatCableMetres(drop.lengthMm),
                      amps: drop.currentA.toFixed(1),
                      drop: (drop.dropV ?? 0).toFixed(2),
                      volts: drop.voltageV,
                      own: formatHundredths(drop.dropPercent ?? 0),
                      upstream: formatHundredths(drop.upstreamPercent),
                      total: formatHundredths(drop.totalPercent),
                    })}
                  </p>
                </>
              )}
            </Row>
          )}
        </Section>
      )}
      <Section
        title={t("circuits.inspector.wiring")}
        action={
          c.boxes.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              {locked ? t("circuits.inspector.orderLocked") : t("circuits.inspector.orderProposed")}
              <OrderLock circuit={c} />
            </span>
          )
        }
      >
        {c.boxes.length > 0 && (
          <p className="text-xs leading-4 text-muted-foreground">{t("circuits.inspector.wiringHint")}</p>
        )}
        <CircuitWiringList tree={tree} c={c} selection={null} onSelect={onSelect} />
      </Section>
      <div className="flex flex-wrap gap-2 px-4 py-3.5">
        <Button variant="outline" className="h-8 text-[13px]" onClick={() => onEdit({ circuitId })}>
          <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={1.75} data-icon="inline-start" />
          {t("circuits.inspector.editDevices")}
        </Button>
        {c.summary.feeds === "lights" && (
          <Button
            variant="outline"
            className="h-8 text-[13px]"
            onClick={() => onEdit({ circuitId, tab: "links" })}
          >
            {t("circuits.inspector.switchLinks")}
          </Button>
        )}
      </div>
    </>
  );
}
