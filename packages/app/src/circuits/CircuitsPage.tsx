import { Add01Icon, ArrowTurnBackwardIcon, Search01Icon, ShieldEnergyIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { useCircuitDrop } from "./boardDrop.ts";
import { BoardStrip } from "./BoardStrip.tsx";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { CircuitCardView, count, NotOnACircuit, WarningNote } from "./CircuitCard.tsx";
import { circuitCards, type CircuitCard } from "./cards.ts";
import { CircuitEditDialog, type CircuitDialogTarget } from "./CircuitEditDialog.tsx";
import { CircuitsInspector, type CircuitsSelection } from "./CircuitsInspector.tsx";
import { cardGroups, groupingStore, useGrouping, type CardGroup, type Grouping } from "./groups.ts";
import { RcboSwitch } from "./RcboSwitch.tsx";
import { diagramTree } from "./wiring/tree.ts";

/*
 * The Circuits page (PRD #256 stories 34–40, layout C of the approved prototype #233): one page for
 * the Circuits and their wiring, which replaces Milestone 4's Circuits and Circuit diagram tabs.
 * The header (Group by Board | Kind, RCD groups | RCBO per circuit, search, Back to suggestions with
 * "n locked", New circuit), the board Warnings, the board strip per Meter (BoardStrip.tsx), then a
 * grid of Circuit cards per group (groups.ts), Not on a circuit, and the docked Inspector on the right.
 *
 * In Board grouping a card's header drags onto another RCD, the RCBO group or a Meter (boardDrop.ts).
 */

export function CircuitsPage() {
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
  const grouping = useGrouping();
  const [dialog, setDialog] = useState<CircuitDialogTarget | null>(null);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<CircuitsSelection | null>(null);
  // A Warnings list row for a Circuit Warning comes here with that Circuit picked.
  const circuitPick = useLayout((s) => s.circuitPick);
  useEffect(() => {
    if (circuitPick === null) return;
    setSelection({ kind: "circuit", circuitId: circuitPick });
    document.getElementById(`circuit-card-${circuitPick}`)?.scrollIntoView?.({ block: "nearest" });
    layoutStore.getState().clearCircuitPick();
  }, [circuitPick]);
  if (plan === null) return null;
  const all = circuitCards(plan);
  const tree = diagramTree(plan);
  const needle = query.trim().toLowerCase();
  const matches = (card: CircuitCard) =>
    needle === "" ||
    [card.circuit.label, card.summary.name, ...card.devices.map((d) => `${d.type.name} ${d.roomName}`)]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  const groups = cardGroups(plan, grouping, {
    lights: all.lights.filter(matches),
    sockets: all.sockets.filter(matches),
    appliances: all.appliances.filter(matches),
  });
  const none = needle !== "" && groups.every((g) => g.cards.length === 0);
  const total = all.lights.length + all.sockets.length + all.appliances.length;
  const boardWarnings = entries.filter((e) => e.ui?.board === "page");
  const pickedId = selection?.kind === "circuit" ? selection.circuitId : null;
  const pickCircuit = (circuitId: string) => {
    setSelection({ kind: "circuit", circuitId });
    document
      .getElementById(`circuit-card-${circuitId}`)
      ?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_22rem] text-[13px] leading-5">
      <div className="min-h-0 min-w-0 overflow-y-auto">
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-6 pt-5 pb-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-lg leading-6 font-semibold tracking-tight">{t("circuits.title")}</h1>
            <p className="text-muted-foreground">
              {total === 1 ? t("circuits.summaryOne") : t("circuits.summary", { count: total })}{" "}
              <span>{t(grouping === "board" ? "circuits.summaryDragBoard" : "circuits.summaryDrag")}</span>{" "}
              <span>{t("circuits.summaryPick")}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <GroupSwitch value={grouping} />
            <RcboSwitch on={plan.ruleSet.rcboPerCircuit} />
            <InputGroup className="h-8 w-56">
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
            {all.lockedCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                onClick={() => sessionStore.getState().applyEdit({ type: "clearCircuitLocks" })}
              >
                <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={2} />
                {t("circuits.back")}
                <span className="rounded-full bg-muted px-2 text-xs leading-5 font-medium">
                  {t("circuits.locked", { count: all.lockedCount })}
                </span>
              </Button>
            )}
            <Button size="sm" className="gap-1.5" onClick={() => setDialog({ newKind: "sockets" })}>
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
              {t("circuits.new")}
            </Button>
          </div>
        </header>
        {boardWarnings.length > 0 && (
          <div className="px-6 pb-4">
            <WarningNote entries={boardWarnings} className="max-w-xl rounded-xl" />
          </div>
        )}
        <BoardStrip
          plan={plan}
          entries={entries}
          pickedCircuit={pickedId}
          pickedMeter={selection?.kind === "meter" ? selection.meterId : null}
          onPickCircuit={pickCircuit}
          onPickMeter={(meterId) => setSelection({ kind: "meter", meterId })}
        />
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
          <div className="flex flex-col gap-5 px-6 pt-1 pb-6">
            {groups.map((g) => (
              <GridGroup key={g.key} group={g}>
                {g.cards.map((card) => (
                  <div
                    key={card.circuit.id}
                    id={`circuit-card-${card.circuit.id}`}
                    className="mb-4 break-inside-avoid"
                  >
                    <CircuitCardView
                      plan={plan}
                      card={card}
                      entries={entries}
                      onEdit={setDialog}
                      picked={pickedId === card.circuit.id}
                      onPick={() => setSelection({ kind: "circuit", circuitId: card.circuit.id })}
                      headerDrag={grouping === "board"}
                    />
                  </div>
                ))}
                {g.key === "lights" && needle === "" && (
                  <div className="mb-4 break-inside-avoid">
                    <button
                      type="button"
                      className="flex h-12 w-full items-center gap-2 rounded-xl border border-dashed border-foreground/20 px-4 text-left font-medium text-foreground/80 transition-colors hover:border-foreground/40 hover:bg-muted/50"
                      onClick={() => setDialog({ newKind: "lights" })}
                    >
                      <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-3.5 shrink-0" />
                      {t("circuits.newLights")}
                      <span className="truncate font-normal text-muted-foreground">
                        {t("circuits.newLightsHint")}
                      </span>
                    </button>
                  </div>
                )}
              </GridGroup>
            ))}
            <div className="max-w-sm">
              <NotOnACircuit rows={all.notOnCircuit} total={all.notOnCircuitCount} />
            </div>
          </div>
        )}
      </div>
      <CircuitsInspector
        plan={plan}
        tree={tree}
        entries={entries}
        selection={selection}
        onSelect={setSelection}
        onEdit={setDialog}
      />
      <CircuitEditDialog target={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

const GROUPINGS: readonly (readonly [Grouping, "circuits.groupBoard" | "circuits.groupKind"])[] = [
  ["board", "circuits.groupBoard"],
  ["kind", "circuits.groupKind"],
];

/** Group by Board | Kind. */
function GroupSwitch({ value }: { value: Grouping }) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      {t("circuits.groupBy")}
      <ToggleGroup
        aria-label={t("circuits.groupBy")}
        value={[value]}
        onValueChange={(next) => {
          const picked = GROUPINGS.find(([g]) => g === next[0])?.[0];
          if (picked !== undefined) groupingStore.getState().setGrouping(picked);
        }}
        spacing={1}
        className="rounded-lg bg-muted p-0.5"
      >
        {GROUPINGS.map(([g, label]) => (
          <ToggleGroupItem
            key={g}
            value={g}
            size="sm"
            className="h-7 px-2.5 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
          >
            {t(label)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** A group's title and count over its cards, flowing in columns of about 290 px; a drop target in Board grouping. */
function GridGroup({ group, children }: { group: CardGroup; children: React.ReactNode }) {
  const drop = useCircuitDrop(group.target);
  return (
    <section
      {...drop.props}
      aria-label={group.title}
      className={cn("flex flex-col gap-2 rounded-xl", drop.over && "ring-2 ring-primary")}
    >
      <div className="flex h-5 min-w-0 items-baseline gap-2 px-0.5 text-xs">
        {group.meterId !== undefined && (
          <HugeiconsIcon
            icon={ShieldEnergyIcon}
            strokeWidth={1.75}
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0 self-center",
              group.tone === "safety" ? "text-destructive" : "text-foreground/60",
            )}
          />
        )}
        <h2 className={cn("font-semibold text-foreground/80", group.tone === "safety" && "text-destructive")}>
          {group.title}
        </h2>
        <span className="truncate text-muted-foreground">
          {group.meta ?? count(group.cards.length, "circuits.countOne", "circuits.count")}
        </span>
      </div>
      <div className="columns-[290px] gap-4">{children}</div>
      {group.cards.length === 0 && group.target !== undefined && (
        <div className="grid h-16 place-items-center rounded-xl border border-dashed border-foreground/20 text-xs text-muted-foreground/70 italic">
          {t("protection.dropCircuitHere")}
        </div>
      )}
    </section>
  );
}
