import type { Plan } from "@wirepath/engine";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DeviceGlyph } from "../devices/DeviceGlyph.tsx";
import { en } from "../messages/en.ts";
import { t, type MessageKey } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { activateWarning } from "../warnings/activate.ts";
import type { WarningEntry } from "../warnings/types.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { layoutStore } from "../workbench/layoutStore.ts";
import { circuitCards, type CardDevice, type CircuitCard, type RoomRow } from "./cards.ts";
import { circuitColors } from "./colors.ts";

/*
 * The Circuits tab (PRD #172 stories 9–11, 14): the engine's Circuits as cards in three columns,
 * Lights | Sockets | Appliances. One-device Circuits are rows in one Appliances card, which ends
 * with Not on a circuit. A Warning shows on its card with its fix; the board Warnings, which are
 * on no Circuit, show above the columns.
 */

const count = (n: number, one: MessageKey, many: MessageKey) => (n === 1 ? t(one) : t(many, { count: n }));

/** The fix's label: `warningFix.<ruleId>` when the rule has one, else "Show on plan". */
function fixLabel(entry: WarningEntry): string {
  const key = `warningFix.${entry.warning.ruleId}`;
  return key in en ? t(key as MessageKey) : t("circuits.showOnPlan");
}

/** The fix: what the Warning's row does (select and pan, or the rule's own action), on the Plan tab. */
function runFix(entry: WarningEntry) {
  activateWarning(entry, sessionStore);
  layoutStore.getState().setTab("plan");
}

export function CircuitsPage() {
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
  if (plan === null) return null;
  const cards = circuitCards(plan);
  const total = cards.lights.length + cards.sockets.length + cards.appliances.length;
  const boardWarnings = entries.filter(
    (e) => e.warning.ruleId === "no-main-board" || e.warning.ruleId === "more-than-one-board",
  );
  return (
    <div className="h-full min-h-0 overflow-y-auto text-[13px] leading-5">
      <header className="flex flex-col gap-1 px-6 pt-5 pb-4">
        <h1 className="text-lg leading-6 font-semibold tracking-tight">{t("circuits.title")}</h1>
        <p className="text-muted-foreground">
          {total === 1 ? t("circuits.summaryOne") : t("circuits.summary", { count: total })}
        </p>
      </header>
      {boardWarnings.length > 0 && (
        <div className="px-6 pb-4">
          <WarningNote entries={boardWarnings} className="max-w-xl rounded-xl" />
        </div>
      )}
      <div className="grid grid-cols-[1.06fr_1fr_1fr] items-start gap-5 px-6 pt-1 pb-6">
        <Column title={t("circuits.lights")} circuits={cards.lights.length}>
          {cards.lights.map((card) => (
            <CircuitCardView key={card.circuit.id} plan={plan} card={card} entries={entries} />
          ))}
        </Column>
        <Column title={t("circuits.sockets")} circuits={cards.sockets.length}>
          {cards.sockets.map((card) => (
            <CircuitCardView key={card.circuit.id} plan={plan} card={card} entries={entries} />
          ))}
        </Column>
        <Column title={t("circuits.appliances")} circuits={cards.appliances.length}>
          {cards.appliances.length > 0 && (
            <Card className="gap-0 rounded-xl py-0 text-[13px] leading-5 shadow-xs">
              <ul aria-label={t("circuits.oneDevice")} className="m-0 list-none p-0">
                {cards.appliances.map((card) => (
                  <ApplianceRow key={card.circuit.id} plan={plan} card={card} entries={entries} />
                ))}
              </ul>
            </Card>
          )}
          <NotOnACircuit rows={cards.off} count={cards.offCount} />
        </Column>
      </div>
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

function WarningNote({ entries, className }: { entries: readonly WarningEntry[]; className?: string }) {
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
          <button
            type="button"
            className="shrink-0 font-semibold text-foreground underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
            onClick={() => runFix(entry)}
          >
            {fixLabel(entry)}
          </button>
        </div>
      ))}
    </div>
  );
}

/** A device's symbol, named in a tooltip with its room. */
function DeviceIcon({ d, className }: { d: CardDevice; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={d.type.name}
            className={cn(
              "grid size-[26px] shrink-0 place-items-center rounded-md text-foreground",
              className,
            )}
          />
        }
      >
        <DeviceGlyph type={d.type} gangs={d.device.gangs} className="size-[22px]" />
      </TooltipTrigger>
      <TooltipContent>{t("circuits.device", { device: d.type.name, room: d.roomName })}</TooltipContent>
    </Tooltip>
  );
}

function RoomRows({ rows }: { rows: readonly RoomRow[] }) {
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
              <DeviceIcon key={d.device.id} d={d} />
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function CircuitCardView({
  plan,
  card,
  entries,
}: {
  plan: Plan;
  card: CircuitCard;
  entries: readonly WarningEntry[];
}) {
  const warnings = warningsOn(card, entries);
  const sockets = card.devices.filter((d) => d.type.kind === "socket").length;
  const meta = [
    card.cableName,
    card.summary.feeds === "sockets"
      ? count(sockets, "circuits.sockets.countOne", "circuits.sockets.count")
      : count(card.devices.length, "circuits.devicesOne", "circuits.devices"),
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
  const name = `${card.circuit.label} ${card.summary.name}`;
  return (
    <Card
      role="article"
      aria-label={name}
      className="gap-0 overflow-visible rounded-xl p-4 text-[13px] leading-5 shadow-xs"
    >
      <div className="flex h-6 min-w-0 items-center gap-2">
        <CodeChip plan={plan} card={card} />
        <span className="truncate text-sm leading-5 font-semibold">{card.summary.name}</span>
      </div>
      <div className="mt-0.5 text-xs leading-4 text-muted-foreground">{meta}</div>
      <div className="mt-2.5">
        {card.rooms.length === 0 ? (
          <p className="border-t py-2 text-muted-foreground">{t("circuits.noDevices")}</p>
        ) : (
          <RoomRows rows={card.rooms} />
        )}
      </div>
      {warnings.length > 0 && <WarningNote entries={warnings} className="-mx-3 mt-2" />}
    </Card>
  );
}

function ApplianceRow({
  plan,
  card,
  entries,
}: {
  plan: Plan;
  card: CircuitCard;
  entries: readonly WarningEntry[];
}) {
  const device = card.devices[0];
  const room = device?.roomName ?? t("circuits.noRoom");
  const warnings = warningsOn(card, entries);
  const name = `${card.circuit.label} ${card.summary.name}`;
  return (
    <li aria-label={name} className="flex flex-col gap-2 border-t px-4 py-3 first:border-t-0">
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
        {device !== undefined && <DeviceIcon d={device} className="text-foreground/80" />}
      </div>
      {warnings.length > 0 && <WarningNote entries={warnings} className="-mx-1" />}
    </li>
  );
}

function NotOnACircuit({ rows, count: n }: { rows: readonly RoomRow[]; count: number }) {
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
