import { circuitLength, circuitLoad, feedsOfDevice, voltageDrop, type Plan } from "@wirepath/engine";
import { Alert02Icon, LockIcon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DeviceGlyph } from "../devices/DeviceGlyph.tsx";
import { t, type MessageKey } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { activateWarning } from "../warnings/activate.ts";
import type { WarningEntry } from "../warnings/types.ts";
import { layoutStore } from "../workbench/layoutStore.ts";
import type { CardDevice, CircuitCard, RoomRow } from "./cards.ts";
import type { CircuitDialogTarget } from "./CircuitEditDialog.tsx";
import { circuitColors } from "./colors.ts";
import { formatCardMetres, formatLoad, formatPercent } from "./numbers.ts";
import { ProtectionChips } from "./ProtectionChips.tsx";
import { SWITCH_RULES, SwitchNote } from "./SwitchNote.tsx";

/*
 * A Circuit card on the Circuits page (PRD #256 stories 37–38, Milestone 4's drag look): its code,
 * name and cable line, its numbers (assessed load, Outlets x / 6 on a sockets Circuit, routed length
 * to the farthest device), its rooms with their device symbols, and its Warnings with their fixes.
 * A symbol drags onto another card of its kind, which moves the device there and Locks it. The
 * header picks the Circuit for the docked Inspector.
 *
 * The MCB and phase chips (dropdowns, ProtectionChips.tsx) come before the numbers.
 *
 * Slots for later tickets: the RCD chip joins the chips (#271), ΔU goes after the length (#272), and
 * in Board grouping the header becomes a drag source onto an RCD, RCBO or Meter (#271).
 */

export const count = (n: number, one: MessageKey, many: MessageKey) =>
  n === 1 ? t(one) : t(many, { count: n });

/** The fix: what the Warning's row does (select and pan, or the rule's own action), on the Plan tab. */
function runFix(entry: WarningEntry) {
  activateWarning(entry, sessionStore);
  layoutStore.getState().setTab("plan");
}

/** The Circuit's code (L1, S2, D3) with its colour. */
export function CodeChip({ plan, circuitId, label }: { plan: Plan; circuitId: string; label: string }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums">
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full"
        style={{ backgroundColor: circuitColors(plan).get(circuitId) }}
      />
      {label}
    </span>
  );
}

/** The Warnings on a Circuit: those naming one of its devices, or the Circuit itself. */
export function warningsOn(
  circuit: { id: string; deviceIds: readonly string[] },
  entries: readonly WarningEntry[],
): WarningEntry[] {
  const ids = new Set([circuit.id, ...circuit.deviceIds]);
  return entries.filter((e) => e.warning.objectIds.some((id) => ids.has(id)));
}

export function WarningNote({
  entries,
  className,
}: {
  entries: readonly WarningEntry[];
  className?: string;
}) {
  return (
    <div
      role="note"
      className={cn("flex flex-col gap-1 rounded-lg bg-warning/15 px-3 py-2 dark:bg-warning/20", className)}
    >
      {entries.map((entry) => (
        <div key={entry.key} className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 text-warning-foreground">
            <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-3.5 shrink-0 text-warning" />
            {entry.text}
          </span>
          <Button
            variant="link"
            size="sm"
            className="h-auto shrink-0 px-0 font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
            onClick={() => runFix(entry)}
          >
            {t(entry.ui?.fix ?? "circuits.showOnPlan")}
          </Button>
        </div>
      ))}
    </div>
  );
}

/** The drag data type that carries a device id from one card to another. */
const DEVICE_DRAG = "application/x-wirepath-device";

/** A device's symbol, named in a tooltip with its room; a closed padlock when it is Locked there. */
function DeviceIcon({
  device: d,
  className,
  draggable = false,
}: {
  device: CardDevice;
  className?: string;
  /** A symbol on a Lights or Sockets card can be dragged onto another card. */
  draggable?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={d.type.name}
            draggable={draggable}
            onDragStart={
              draggable
                ? (e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData(DEVICE_DRAG, d.device.id);
                  }
                : undefined
            }
            className={cn(
              "relative grid size-[26px] shrink-0 place-items-center rounded-md text-foreground",
              draggable && "cursor-grab active:cursor-grabbing",
              className,
            )}
          />
        }
      >
        <DeviceGlyph type={d.type} gangs={d.device.gangs} className="size-[22px]" />
        {d.locked && (
          <HugeiconsIcon
            icon={LockIcon}
            strokeWidth={2}
            aria-hidden="true"
            data-locked="true"
            className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-foreground p-0.5 text-background"
          />
        )}
      </TooltipTrigger>
      <TooltipContent>
        {d.locked
          ? t("circuits.lockedTooltip", {
              device: t("circuits.device", { device: d.type.name, room: d.roomName }),
            })
          : t("circuits.device", { device: d.type.name, room: d.roomName })}
      </TooltipContent>
    </Tooltip>
  );
}

export function RoomRows({ rows, draggable = false }: { rows: readonly RoomRow[]; draggable?: boolean }) {
  return (
    <ul aria-label={t("circuits.byRoom")} className="m-0 list-none p-0">
      {rows.map((row) => (
        <li
          key={row.spaceId}
          aria-label={row.roomName}
          className="grid min-h-8 grid-cols-[84px_minmax(0,1fr)] items-center border-t"
        >
          <span className="truncate text-foreground/80">{row.roomName}</span>
          <span className="flex flex-wrap items-center gap-0.5 py-0.5">
            {row.devices.map((d) => (
              <DeviceIcon key={d.device.id} device={d} draggable={draggable} />
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A number on the card, amber with a tooltip when it is over the Circuit's limit. */
function Over({ over, tip, children }: { over: boolean; tip: string; children: ReactNode }) {
  if (!over) return <span>{children}</span>;
  return (
    <Tip text={tip}>
      <span data-over="true" className="font-semibold text-warning-foreground">
        {children}
      </span>
    </Tip>
  );
}

/**
 * Assessed load, Outlets x / 6 (sockets only), the routed length to the farthest device and, once
 * it is routed, the voltage drop (own + Upstream drop; amber over the Circuit's own limit).
 */
export function CircuitNumbers({ plan, circuitId }: { plan: Plan; circuitId: string }) {
  const load = circuitLoad(plan, circuitId);
  const length = circuitLength(plan, circuitId);
  const drop = voltageDrop(plan, circuitId);
  if (load === undefined) return null;
  return (
    <p aria-label={t("circuits.numbers")} className="text-xs leading-4 text-muted-foreground tabular-nums">
      <Over over={load.overLoad} tip={t("circuits.loadOver", { limit: formatLoad(load.limitW) })}>
        {formatLoad(load.assessedLoadW)}
      </Over>
      {load.maxOutlets !== null && (
        <>
          <span aria-hidden="true">{" · "}</span>
          <Over over={load.overOutlets} tip={t("circuits.outletsOver", { max: load.maxOutlets })}>
            {t("circuits.outlets", { outlets: load.outlets, max: load.maxOutlets })}
          </Over>
        </>
      )}
      <span aria-hidden="true">{" · "}</span>
      <span>
        {length?.farthestMm == null ? t("circuits.notRouted") : formatCardMetres(length.farthestMm)}
      </span>
      {drop?.totalPercent != null && (
        <>
          <span aria-hidden="true">{" · "}</span>
          <Over
            over={drop.over}
            tip={t("circuits.dropOver", {
              limit: formatPercent(drop.limitPercent),
              own: formatPercent(drop.dropPercent ?? 0),
              upstream: formatPercent(drop.upstreamPercent),
            })}
          >
            {t("circuits.drop", { percent: drop.totalPercent.toFixed(1) })}
          </Over>
        </>
      )}
    </p>
  );
}

export function CircuitCardView({
  plan,
  card,
  entries,
  onEdit,
  picked = false,
  onPick,
}: {
  plan: Plan;
  card: CircuitCard;
  entries: readonly WarningEntry[];
  onEdit: (target: CircuitDialogTarget) => void;
  /** Its panel is in the docked Inspector. */
  picked?: boolean;
  onPick: () => void;
}) {
  const all = warningsOn(card.circuit, entries);
  const warnings = all.filter((e) => !SWITCH_RULES.has(e.warning.ruleId));
  const switchWarnings = all.filter((e) => SWITCH_RULES.has(e.warning.ruleId));
  const [over, setOver] = useState(false);
  // Only lights and sockets move between Circuits; an appliance's Circuit is its own.
  const draggable = card.summary.feeds === "lights" || card.summary.feeds === "sockets";
  /** A device of this card's kind, from another card, can be dropped here (a drag shows its type, its data only on drop). */
  const deviceOf = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData(DEVICE_DRAG);
    const device = plan.devices.find((d) => d.id === id);
    return device !== undefined &&
      feedsOfDevice(plan, device) === card.summary.feeds &&
      !card.circuit.deviceIds.includes(device.id)
      ? device
      : undefined;
  };
  const meta = [
    card.cableName,
    count(card.boxes, "circuits.boxesOne", "circuits.boxes"),
    card.summary.feeds === "sockets"
      ? count(card.sockets, "circuits.sockets.countOne", "circuits.sockets.count")
      : count(card.devices.length, "circuits.devicesOne", "circuits.devices"),
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
  return (
    <Card
      role="article"
      aria-label={card.title}
      aria-current={picked || undefined}
      className={cn(
        "gap-0 overflow-visible rounded-xl p-4 text-[13px] leading-5 shadow-xs",
        picked && "ring-2 ring-foreground/70",
        over && "ring-2 ring-primary",
      )}
      onDragOver={(e) => {
        if (!draggable || !Array.from(e.dataTransfer.types).includes(DEVICE_DRAG)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const device = deviceOf(e);
        if (device === undefined) return;
        e.preventDefault();
        sessionStore
          .getState()
          .applyEdit({ type: "moveDevices", deviceIds: [device.id], circuitId: card.circuit.id });
      }}
    >
      <div className="flex h-6 min-w-0 cursor-pointer items-center gap-2" onClick={onPick}>
        <CodeChip plan={plan} circuitId={card.circuit.id} label={card.circuit.label} />
        <button
          type="button"
          aria-label={t("circuits.pick", { circuit: card.title })}
          aria-pressed={picked}
          className="min-w-0 flex-1 truncate text-left text-sm leading-5 font-semibold hover:underline focus-visible:underline focus-visible:outline-none"
          onClick={(e) => {
            e.stopPropagation();
            onPick();
          }}
        >
          {card.summary.name}
        </button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="-mr-2 text-muted-foreground"
          aria-label={t("circuits.edit", { circuit: card.title })}
          onClick={(e) => {
            e.stopPropagation();
            onEdit({ circuitId: card.circuit.id });
          }}
        >
          <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
        </Button>
      </div>
      <div className="mt-0.5 text-xs leading-4 text-muted-foreground">{meta}</div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <ProtectionChips plan={plan} circuit={card.circuit} />
        <CircuitNumbers plan={plan} circuitId={card.circuit.id} />
      </div>
      <div className="mt-2.5">
        {card.rooms.length === 0 ? (
          <p className="border-t py-2 text-muted-foreground">{t("circuits.noDevices")}</p>
        ) : (
          <RoomRows rows={card.rooms} draggable={draggable} />
        )}
      </div>
      {warnings.length > 0 && <WarningNote entries={warnings} className="-mx-3 mt-2" />}
      {switchWarnings.length > 0 && (
        <SwitchNote
          entries={switchWarnings}
          devices={card.devices}
          onLinks={() => onEdit({ circuitId: card.circuit.id, tab: "links" })}
          className="-mx-3 mt-2"
        />
      )}
    </Card>
  );
}

export function NotOnACircuit({ rows, total: n }: { rows: readonly RoomRow[]; total: number }) {
  const title = n === 0 ? t("circuits.off") : t("circuits.offCount", { count: n });
  return (
    <section aria-label={title} className="rounded-xl bg-muted/40 px-4 py-3.5 ring-1 ring-border">
      <h3 className="font-semibold">{title}</h3>
      {n === 0 ? (
        <p className="mt-0.5 text-muted-foreground">{t("circuits.offNone")}</p>
      ) : (
        <>
          <p className="mt-0.5 text-muted-foreground">{t("circuits.offSome")}</p>
          <div className="mt-2">
            <RoomRows rows={rows} />
          </div>
        </>
      )}
    </section>
  );
}
