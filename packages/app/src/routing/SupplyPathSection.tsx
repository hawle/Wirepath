import { InspectorPanel, Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { formatCableMetres } from "../units/length.ts";
import { Tip } from "../ui/Tip.tsx";
import { layoutStore } from "../workbench/layoutStore.ts";
import { cableRows, endName } from "./routePick.ts";
import { Row } from "./RoutePickSection.tsx";
import { useRouting } from "./routingStore.ts";
import { useSupplyPath } from "./useSupplyPath.ts";

/**
 * The Inspector's Supply path (#187), while Isolate shows one: "Supply path", then
 * "Main board → Light · Living · 6 cables · 44.0 m" and the cables in order from the board, each a
 * row like a picked run's (hover lights it, a click isolates it). Show all ends Isolate.
 */
export function SupplyPathSection() {
  const plan = useSession((s) => s.plan);
  const result = useRouting((s) => s.result);
  const isolated = useRouting((s) => s.isolatedCable);
  const supply = useSupplyPath();
  if (plan === null || supply === null) return null;
  const rows = cableRows(plan, result, supply.cableIds);
  const first = plan.cables.find((c) => c.id === supply.cableIds[0]);
  const lengths = result?.summary.lengthByCableMm ?? {};
  const total = supply.cableIds.reduce((sum, id) => sum + (lengths[id] ?? 0), 0);
  return (
    <InspectorPanel
      aria-label={t("supplyPath.title")}
      title={t("supplyPath.title")}
      action={
        <Tip text={t("supplyPath.showAllTitle")}>
          <Button variant="ghost" size="xs" onClick={() => layoutStore.getState().setIsolate(null)}>
            {t("supplyPath.showAll")}
          </Button>
        </Tip>
      }
    >
      <Muted className="-mt-2 text-xs">
        {t("supplyPath.heading", {
          from: first === undefined ? "" : endName(plan, first.from),
          to: endName(plan, supply.deviceId),
          cables: rows.length === 1 ? t("supplyPath.cable") : t("supplyPath.cables", { count: rows.length }),
          length: formatCableMetres(total),
        })}
      </Muted>
      <ol className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label={t("supplyPath.list")}>
        {rows.map((row) => (
          <Row
            key={row.cableId}
            row={row}
            isolated={isolated === row.cableId}
            waypointIds={plan.waypoints.filter((w) => w.cableId === row.cableId).map((w) => w.id)}
          />
        ))}
      </ol>
    </InspectorPanel>
  );
}
