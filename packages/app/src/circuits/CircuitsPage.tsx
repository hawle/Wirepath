import { feedsOfDevice, type Plan } from "@wirepath/engine";
import {
  Add01Icon,
  Alert02Icon,
  ArrowTurnBackwardIcon,
  MoreHorizontalIcon,
  SquareLock02Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DeviceGlyph } from "../devices/DeviceGlyph.tsx";
import { t, type MessageKey } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { activateWarning } from "../warnings/activate.ts";
import type { WarningEntry } from "../warnings/types.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { layoutStore } from "../workbench/layoutStore.ts";
import { circuitCards, type CardDevice, type CircuitCard, type RoomRow } from "./cards.ts";
import { CircuitEditDialog, type CircuitDialogTarget } from "./CircuitEditDialog.tsx";
import { circuitColors } from "./colors.ts";
import { SWITCH_RULES, SwitchNote } from "./SwitchNote.tsx";
// PROTOTYPE (#233)
import { PROTO_CIRCUIT_DRAG } from "../prototypeProtection/diagram.tsx";
import { ProtectionLine, useProtection, WarningRow, warningsFor } from "../prototypeProtection/ui.tsx";

/*
 * The Circuits tab (PRD #172 stories 9–11, 14): the engine's Circuits as cards in three columns,
 * Lights | Sockets | Appliances. One-device Circuits are rows in one Appliances card, which ends
 * with Not on a circuit. A Warning shows on its card with its fix; the board Warnings, which are
 * on no Circuit, show above the columns.
 */

const count = (n: number, one: MessageKey, many: MessageKey) => (n === 1 ? t(one) : t(many, { count: n }));

/** The fix: what the Warning's row does (select and pan, or the rule's own action), on the Plan tab. */
function runFix(entry: WarningEntry) {
  activateWarning(entry, sessionStore);
  layoutStore.getState().setTab("plan");
}

export function CircuitsPage() {
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
  const [dialog, setDialog] = useState<CircuitDialogTarget | null>(null);
  const [query, setQuery] = useState("");
  if (plan === null) return null;
  const all = circuitCards(plan);
  const needle = query.trim().toLowerCase();
  const matches = (card: CircuitCard) =>
    needle === "" ||
    [card.circuit.label, card.summary.name, ...card.devices.map((d) => `${d.type.name} ${d.roomName}`)]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  const cards = {
    ...all,
    lights: all.lights.filter(matches),
    sockets: all.sockets.filter(matches),
    appliances: all.appliances.filter(matches),
  };
  const none = needle !== "" && cards.lights.length + cards.sockets.length + cards.appliances.length === 0;
  const total = all.lights.length + all.sockets.length + all.appliances.length;
  const boardWarnings = entries.filter((e) => e.ui?.board === true);
  return (
    <div className="h-full min-h-0 overflow-y-auto text-[13px] leading-5">
      <header className="flex items-end justify-between gap-4 px-6 pt-5 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg leading-6 font-semibold tracking-tight">{t("circuits.title")}</h1>
          <p className="text-muted-foreground">
            {total === 1 ? t("circuits.summaryOne") : t("circuits.summary", { count: total })}{" "}
            <span>{t("circuits.summaryDrag")}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <InputGroup className="h-8 w-60">
            <InputGroupAddon>
              <HugeiconsIcon icon={Search01Icon} strokeWidth={1.75} />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              placeholder={t("circuits.searchPlaceholder")}
              aria-label={t("circuits.search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </InputGroup>
          {cards.pinnedCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => sessionStore.getState().applyEdit({ type: "clearCircuitPins" })}
            >
              <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={2} />
              {t("circuits.back")}
              <span className="rounded-full bg-muted px-2 text-xs leading-5 font-medium">
                {t("circuits.pinned", { count: cards.pinnedCount })}
              </span>
            </Button>
          )}
          <Button size="sm" className="gap-1.5" onClick={() => setDialog({ newKind: "sockets" })}>
            <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
            {t("circuits.new")}
          </Button>
        </div>
      </header>
      <CircuitEditDialog target={dialog} onClose={() => setDialog(null)} />
      {boardWarnings.length > 0 && (
        <div className="px-6 pb-4">
          <WarningNote entries={boardWarnings} className="max-w-xl rounded-xl" />
        </div>
      )}
      {none ? (
        <div className="px-6 pb-6">
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>{t("circuits.noMatch", { query })}</EmptyTitle>
              <EmptyDescription>{t("circuits.noMatchHint")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <div className="grid grid-cols-[1.06fr_1fr_1fr] items-start gap-5 px-6 pt-1 pb-6">
          <Column title={t("circuits.lights")} circuits={cards.lights.length}>
            {cards.lights.map((card) => (
              <CircuitCardView
                key={card.circuit.id}
                plan={plan}
                card={card}
                entries={entries}
                onEdit={setDialog}
              />
            ))}
            {needle === "" && (
              <button
                type="button"
                className="flex h-12 items-center gap-2 rounded-xl border border-dashed border-foreground/20 px-4 text-left font-medium text-foreground/80 transition-colors hover:border-foreground/40 hover:bg-muted/50"
                onClick={() => setDialog({ newKind: "lights" })}
              >
                <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-3.5" />
                {t("circuits.newLights")}
                <span className="font-normal text-muted-foreground">{t("circuits.newLightsHint")}</span>
              </button>
            )}
          </Column>
          <Column title={t("circuits.sockets")} circuits={cards.sockets.length}>
            {cards.sockets.map((card) => (
              <CircuitCardView
                key={card.circuit.id}
                plan={plan}
                card={card}
                entries={entries}
                onEdit={setDialog}
              />
            ))}
          </Column>
          <Column title={t("circuits.appliances")} circuits={cards.appliances.length}>
            {cards.appliances.length > 0 && (
              <Card className="gap-0 rounded-xl py-0 text-[13px] leading-5 shadow-xs">
                <ul aria-label={t("circuits.oneDevice")} className="m-0 list-none p-0">
                  {cards.appliances.map((card) => (
                    <ApplianceRow
                      key={card.circuit.id}
                      plan={plan}
                      card={card}
                      entries={entries}
                      onEdit={setDialog}
                    />
                  ))}
                </ul>
              </Card>
            )}
            <NotOnACircuit rows={cards.notOnCircuit} total={cards.notOnCircuitCount} />
          </Column>
        </div>
      )}
    </div>
  );
}

function Column({ title, circuits, children }: { title: string; circuits: number; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label={title}>
      <div className="flex h-5 items-baseline gap-2 px-0.5 text-xs">
        <h2 className="font-semibold text-foreground/80">{title}</h2>
        <span className="text-muted-foreground">
          {count(circuits, "circuits.countOne", "circuits.count")}
        </span>
      </div>
      {children}
    </section>
  );
}

/** The Circuit's code (L1, S2, D3) with its colour. */
function CodeChip({ plan, card }: { plan: Plan; card: CircuitCard }) {
  return (
    <span className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[11px] leading-4 font-semibold text-foreground/80 tabular-nums">
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full"
        style={{ backgroundColor: circuitColors(plan).get(card.circuit.id) }}
      />
      {card.circuit.label}
    </span>
  );
}

/** The Warnings on a Circuit: those naming one of its devices, or the Circuit itself. */
function warningsOn(card: CircuitCard, entries: readonly WarningEntry[]): WarningEntry[] {
  const ids = new Set([card.circuit.id, ...card.circuit.deviceIds]);
  return entries.filter((e) => e.warning.objectIds.some((id) => ids.has(id)));
}

export function WarningNote({ entries, className }: { entries: readonly WarningEntry[]; className?: string }) {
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

/** A device's symbol, named in a tooltip with its room. */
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
        {d.pinned && (
          <HugeiconsIcon
            icon={SquareLock02Icon}
            strokeWidth={2}
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-foreground p-0.5 text-background"
          />
        )}
      </TooltipTrigger>
      <TooltipContent>
        {d.pinned
          ? t("circuits.pinnedTooltip", {
              device: t("circuits.device", { device: d.type.name, room: d.roomName }),
            })
          : t("circuits.device", { device: d.type.name, room: d.roomName })}
      </TooltipContent>
    </Tooltip>
  );
}

/** The drag data type that carries a device id from one card to another. */
export const DEVICE_DRAG = "application/x-wirepath-device";

function RoomRows({ rows, draggable = false }: { rows: readonly RoomRow[]; draggable?: boolean }) {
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

export function CircuitCardView({
  plan,
  card,
  entries,
  onEdit,
  picked = false,
  onPick,
  compact = false,
  footer,
  className,
}: {
  plan: Plan;
  card: CircuitCard;
  entries: readonly WarningEntry[];
  onEdit: (target: CircuitDialogTarget) => void;
  /** PROTOTYPE (#233): the merged Circuits page picks a card (its panel in the Inspector). */
  picked?: boolean;
  onPick?: () => void;
  compact?: boolean;
  /** PROTOTYPE (#233): what goes under the rooms, e.g. the Circuit's wiring. */
  footer?: ReactNode;
  className?: string;
}) {
  const all = warningsOn(card, entries);
  const warnings = all.filter((e) => !SWITCH_RULES.has(e.warning.ruleId));
  const switchWarnings = all.filter((e) => SWITCH_RULES.has(e.warning.ruleId));
  const [over, setOver] = useState(false);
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
      className={cn(
        "gap-0 overflow-visible rounded-xl p-4 text-[13px] leading-5 shadow-xs",
        compact && "p-3",
        picked && "ring-2 ring-foreground/70",
        over && "ring-2 ring-primary",
        className,
      )}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes(DEVICE_DRAG)) return;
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
      <div
        className={cn("flex h-6 min-w-0 items-center gap-2", onPick && "cursor-pointer")}
        draggable={onPick !== undefined}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData(PROTO_CIRCUIT_DRAG, card.circuit.id);
        }}
        onClick={onPick}
      >
        <CodeChip plan={plan} card={card} />
        <span className="flex-1 truncate text-sm leading-5 font-semibold">{card.summary.name}</span>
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
      {!compact && <div className="mt-0.5 text-xs leading-4 text-muted-foreground">{meta}</div>}
      <ProtoLine circuitId={card.circuit.id} className="mt-2" compact={compact} />
      <div className="mt-2.5">
        {card.rooms.length === 0 ? (
          <p className="border-t py-2 text-muted-foreground">{t("circuits.noDevices")}</p>
        ) : (
          <RoomRows rows={card.rooms} draggable />
        )}
      </div>
      <ProtoWarnings circuitId={card.circuit.id} className="-mx-3 mt-2" />
      {warnings.length > 0 && <WarningNote entries={warnings} className="-mx-3 mt-2" />}
      {switchWarnings.length > 0 && (
        <SwitchNote
          entries={switchWarnings}
          devices={card.devices}
          onLinks={() => onEdit({ circuitId: card.circuit.id, tab: "links" })}
          className="-mx-3 mt-2"
        />
      )}
      {footer}
    </Card>
  );
}

function ApplianceRow({
  plan,
  card,
  entries,
  onEdit,
}: {
  plan: Plan;
  card: CircuitCard;
  entries: readonly WarningEntry[];
  onEdit: (target: CircuitDialogTarget) => void;
}) {
  const device = card.devices[0];
  const room = device?.roomName ?? t("circuits.noRoom");
  const warnings = warningsOn(card, entries);
  return (
    <li aria-label={card.title} className="flex flex-col gap-2 border-t px-4 py-3 first:border-t-0">
      <div className="flex items-center gap-3">
        <CodeChip plan={plan} card={card} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{card.summary.name}</span>
          <span className="truncate text-muted-foreground">
            {card.summary.feeds === "direct"
              ? t("circuits.direct", { room })
              : t("circuits.dedicated", { room })}
          </span>
        </span>
        {device !== undefined && <DeviceIcon device={device} className="text-foreground/80" />}
        <Button
          variant="ghost"
          size="icon-sm"
          className="-mr-2 text-muted-foreground"
          aria-label={t("circuits.edit", { circuit: card.title })}
          onClick={() => onEdit({ circuitId: card.circuit.id })}
        >
          <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
        </Button>
      </div>
      <ProtoLine circuitId={card.circuit.id} className="pl-[52px]" compact />
      <ProtoWarnings circuitId={card.circuit.id} className="-mx-1" />
      {warnings.length > 0 && <WarningNote entries={warnings} className="-mx-1" />}
    </li>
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

/* PROTOTYPE (#233): the protection line and the rule Warnings on a card. */
function ProtoLine({ circuitId, className, compact }: { circuitId: string; className?: string; compact?: boolean }) {
  const p = useProtection();
  const c = p?.byId.get(circuitId);
  if (!p || !c) return null;
  return (
    <div className={className}>
      <ProtectionLine c={c} p={p} compact={compact} />
    </div>
  );
}

function ProtoWarnings({ circuitId, className }: { circuitId: string; className?: string }) {
  const p = useProtection();
  if (!p) return null;
  const ws = warningsFor(p, circuitId);
  return (
    <>
      {ws.map((w) => (
        <WarningRow key={w.key} w={w} className={className} />
      ))}
    </>
  );
}
