import { ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { routingStore, useRouting } from "../routing/routingStore.ts";
import { usePlanApartFromRoutes } from "../routing/sameUnlessRoutes.ts";
import { layoutStore, useLayout } from "../workbench/layoutStore.ts";
import { circuitLegend, type Legend, type LegendEntry } from "./legend.ts";

/** The legend of the open Plan, or null with no project; a routing result does not change it. */
function useLegend(): Legend | null {
  const plan = usePlanApartFromRoutes();
  return useMemo(() => (plan === null ? null : circuitLegend(plan)), [plan]);
}

/** Hidden ids that are still Circuits of the Plan (the id of a deleted Circuit does not count). */
function useHiddenIn(legend: Legend | null): ReadonlySet<string> {
  const hidden = useRouting((s) => s.hiddenCircuits);
  return useMemo(
    () => new Set(legend?.all.filter((e) => hidden.includes(e.id)).map((e) => e.id)),
    [legend, hidden],
  );
}

/** The drawer can be pulled open to the legend only while Routes is on. */
export const useLegendCanOpen = (): boolean => useRouting((s) => s.routesOn);

const Swatch = ({ color, off }: { color: string; off?: boolean }) => (
  <span
    aria-hidden
    className={cn("inline-block size-2.5 shrink-0 rounded-full ring-1 ring-background", off && "opacity-25")}
    style={{ backgroundColor: color }}
  />
);

/** "Circuits ●●● all 21 shown" in the peek; a click opens or closes the legend. */
export function CircuitsPeekLine() {
  const legend = useLegend();
  const routesOn = useRouting((s) => s.routesOn);
  const open = useLayout((s) => s.drawerOpen);
  const hidden = useHiddenIn(legend);
  if (legend === null) return null;
  if (!routesOn) return <span className="text-xs text-muted-foreground">{t("legend.routesOff")}</span>;
  const shown = legend.all.filter((e) => !hidden.has(e.id));
  const total = legend.all.length;
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={t("legend.title")}
      onClick={() => layoutStore.getState().setDrawerOpen(!open)}
      className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-xs hover:bg-muted"
    >
      <span className="font-medium">{t("legend.title")}</span>
      <span className="flex -space-x-0.5">
        {shown.slice(0, 8).map((e) => (
          <Swatch key={e.id} color={e.color} />
        ))}
      </span>
      <span className="truncate text-muted-foreground" data-testid="legend-summary">
        {hidden.size === 0
          ? t("legend.allShown", { total })
          : t("legend.someShown", { shown: shown.length, total })}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1 text-muted-foreground">
        {open ? t("legend.close") : t("legend.open")}
        <HugeiconsIcon
          icon={ArrowUp01Icon}
          strokeWidth={2}
          className={cn("size-3.5 transition-transform", open && "rotate-180")}
        />
      </span>
    </button>
  );
}

function Row({ entry, off, allIds }: { entry: LegendEntry; off: boolean; allIds: readonly string[] }) {
  const store = routingStore.getState;
  return (
    <li>
      <button
        type="button"
        aria-pressed={!off}
        className={cn(
          "flex h-6 w-full items-center gap-2 rounded px-1.5 text-left text-xs hover:bg-muted",
          off && "text-muted-foreground",
        )}
        onMouseEnter={() => store().setHoverCircuit(entry.id)}
        onMouseLeave={() => store().setHoverCircuit(null)}
        onFocus={() => store().setHoverCircuit(entry.id)}
        onBlur={() => store().setHoverCircuit(null)}
        onClick={() => store().toggleCircuit(entry.id)}
        onDoubleClick={() => store().showOnlyCircuit(entry.id, allIds)}
      >
        <Swatch color={entry.color} off={off} />
        <span className={cn("w-6 shrink-0 font-semibold tabular-nums", off && "line-through")}>
          {entry.code}
        </span>
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        <span className="text-muted-foreground tabular-nums">
          {entry.cables === 1 ? t("legend.cablesOne") : t("legend.cables", { count: entry.cables })}
        </span>
      </button>
    </li>
  );
}

/** The drawer's body: three columns of Circuits; click hides or shows, double-click shows only one. */
export function CircuitLegend() {
  const legend = useLegend();
  const hidden = useHiddenIn(legend);
  if (legend === null) return null;
  const allIds = legend.all.map((e) => e.id);
  const columns = [
    { key: "lights", title: t("legend.lights"), entries: legend.lights },
    { key: "sockets", title: t("legend.sockets"), entries: legend.sockets },
    { key: "appliances", title: t("legend.appliances"), entries: legend.appliances },
  ] as const;
  const noneHidden = hidden.size === 0;
  return (
    <section aria-label={t("legend.label")} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <span className="text-xs text-muted-foreground">{t("legend.hint")}</span>
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="xs"
          onClick={() => routingStore.getState().setHiddenCircuits(noneHidden ? allIds : [])}
        >
          {noneHidden ? t("legend.hideAll") : t("legend.showAll")}
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-x-4 overflow-y-auto px-2 pb-2">
        {columns.map((column) => (
          <div key={column.key} data-column={column.key} className="flex min-w-0 flex-col">
            <h3 className="px-1.5 pb-1 text-xs font-medium text-muted-foreground">{column.title}</h3>
            <ul className="m-0 flex list-none flex-col p-0">
              {column.entries.map((e) => (
                <Row key={e.id} entry={e} off={hidden.has(e.id)} allIds={allIds} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
