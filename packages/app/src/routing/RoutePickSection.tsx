import { useEffect } from "react";
import { InspectorPanel, Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { cableRows, cablesHere, pickHeading, type CableRow } from "./routePick.ts";
import { routingStore, useRouting } from "./routingStore.ts";

export function Row({ row, isolated }: { row: CableRow; isolated: boolean }) {
  const store = routingStore.getState();
  return (
    <li>
      <button
        type="button"
        aria-pressed={isolated}
        aria-label={t("routePick.row", {
          code: row.circuitCode,
          kind: row.kind,
          from: row.from,
          to: row.to,
          length: row.length,
        })}
        data-cable-row={row.cableId}
        className={cn(
          "flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
          isolated && "bg-muted ring-1 ring-ring/40",
        )}
        onClick={() => store.toggleIsolatedCable(row.cableId)}
        onPointerEnter={() => store.setHoverCable(row.cableId)}
        onPointerLeave={() => store.setHoverCable(null)}
        onFocus={() => store.setHoverCable(row.cableId)}
        onBlur={() => store.setHoverCable(null)}
      >
        <span
          aria-hidden
          className="mt-1.5 inline-block size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: row.color }}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5">
            <span className="rounded bg-muted px-1 font-mono text-xs">{row.circuitCode}</span>
            <span className="truncate">{row.kind}</span>
            <Muted className="ml-auto text-xs tabular-nums">{row.length}</Muted>
          </span>
          <Muted className="truncate text-xs">
            {row.from} → {row.to}
          </Muted>
        </span>
      </button>
    </li>
  );
}

/**
 * The Inspector for a picked run, Drill point, Crossing or Room junction box (#186): "Attic run",
 * "1.9 m · 1 cable here", then one row per cable (Circuit code, kind, from → to, length). A row
 * click isolates its cable (again: all of them), hovering a row lights its cable. Back ends the pick,
 * and so does an edit or a re-route that leaves the picked thing gone.
 */
export function RoutePickSection() {
  const plan = useSession((s) => s.plan);
  const pick = useRouting((s) => s.picked);
  const result = useRouting((s) => s.result);
  const isolated = useRouting((s) => s.isolatedCable);
  const heading = plan === null || pick === null ? null : pickHeading(plan, result, pick);
  const gone = heading === null;
  useEffect(() => {
    if (gone) routingStore.getState().clearPick();
  }, [gone]);
  if (plan === null || heading === null) return null;
  const rows = cableRows(plan, result, heading.cableIds);
  return (
    <InspectorPanel
      aria-label={heading.title}
      title={heading.title}
      action={
        <Tip text={t("routePick.backTitle")}>
          <Button variant="ghost" size="xs" onClick={() => routingStore.getState().clearPick()}>
            {t("routePick.back")}
          </Button>
        </Tip>
      }
    >
      <Muted className="-mt-2 text-xs">
        {t("routePick.heading", { detail: heading.detail, cables: cablesHere(rows.length) })}
      </Muted>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label={t("routePick.cables")}>
        {rows.map((row) => (
          <Row key={row.cableId} row={row} isolated={isolated === row.cableId} />
        ))}
      </ul>
    </InspectorPanel>
  );
}
