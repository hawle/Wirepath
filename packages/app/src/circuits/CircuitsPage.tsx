import { Add01Icon, ArrowTurnBackwardIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { t } from "../messages/t.ts";
import { sessionStore, useSession } from "../session/store.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { CircuitCardView, count, NotOnACircuit, WarningNote } from "./CircuitCard.tsx";
import { circuitCards, type CircuitCard } from "./cards.ts";
import { CircuitEditDialog, type CircuitDialogTarget } from "./CircuitEditDialog.tsx";
import { CircuitsInspector, type CircuitsSelection } from "./CircuitsInspector.tsx";
import { MeterHeads } from "./MeterHeads.tsx";
import { cardGroups, type CardGroup } from "./groups.ts";
import { diagramTree } from "./wiring/tree.ts";

/*
 * The Circuits page (PRD #256 stories 34–40, layout C of the approved prototype #233): one page for
 * the Circuits and their wiring, which replaces Milestone 4's Circuits and Circuit diagram tabs.
 * The header (search, Back to suggestions with "n locked", New circuit), the board Warnings, then a
 * grid of Circuit cards per group (Kind: Lights / Sockets / Appliances), Not on a circuit, and the
 * docked Inspector on the right.
 *
 * A row of Meter heads above the groups picks a Meter for the Inspector (its phases).
 *
 * Slots for later tickets: the Group by Board | Kind switch and the RCD groups | RCBO per circuit
 * switch go in the header before Back to suggestions (#271); the Meter heads grow into the board
 * strip per Meter (main switch, SPD, RCD brackets of Circuit chips, phase bars) (#271).
 */

export function CircuitsPage() {
  const plan = useSession((s) => s.plan);
  const entries = useWarningEntries();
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
  const groups = cardGroups({
    lights: all.lights.filter(matches),
    sockets: all.sockets.filter(matches),
    appliances: all.appliances.filter(matches),
  });
  const none = needle !== "" && groups.every((g) => g.cards.length === 0);
  const total = all.lights.length + all.sockets.length + all.appliances.length;
  const boardWarnings = entries.filter((e) => e.ui?.board === true);
  const pickedId = selection?.kind === "circuit" ? selection.circuitId : null;
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_22rem] text-[13px] leading-5">
      <div className="min-h-0 min-w-0 overflow-y-auto">
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-6 pt-5 pb-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-lg leading-6 font-semibold tracking-tight">{t("circuits.title")}</h1>
            <p className="text-muted-foreground">
              {total === 1 ? t("circuits.summaryOne") : t("circuits.summary", { count: total })}{" "}
              <span>{t("circuits.summaryDrag")}</span> <span>{t("circuits.summaryPick")}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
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
                onClick={() => sessionStore.getState().applyEdit({ type: "clearCircuitPins" })}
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
        <MeterHeads
          plan={plan}
          picked={selection?.kind === "meter" ? selection.meterId : null}
          onPick={(meterId) => setSelection({ kind: "meter", meterId })}
        />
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

/** A group's title and count over its cards, flowing in columns of about 290 px. */
function GridGroup({ group, children }: { group: CardGroup; children: React.ReactNode }) {
  const title = t(group.title);
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex h-5 items-baseline gap-2 px-0.5 text-xs">
        <h2 className="font-semibold text-foreground/80">{title}</h2>
        <span className="text-muted-foreground">
          {count(group.cards.length, "circuits.countOne", "circuits.count")}
        </span>
      </div>
      <div className="columns-[290px] gap-4">{children}</div>
    </section>
  );
}
