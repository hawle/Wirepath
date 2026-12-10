import { useEffect } from "react";
import { InspectorPanel, Muted } from "@/components/inspector";
import { LockIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { BINDINGS, currentPlatform, displayKeys } from "../keymap/registry.ts";
import { useWarningEntries } from "../warnings/useWarnings.ts";
import { CableTypeSection } from "./CableTypeSection.tsx";
import { removeWaypoints, unlockBox } from "./pinDrag.ts";
import { cableRows, cablesHere, pickHeading, type CableRow, type RoutePick } from "./routePick.ts";
import { routingStore, useRouting } from "./routingStore.ts";

export function Row({
  row,
  isolated,
  waypointIds = [],
  detail = false,
}: {
  row: CableRow;
  isolated: boolean;
  /** The cable's Waypoints (#190): a pin badge and Remove all when there are any. */
  waypointIds?: readonly string[];
  /** Show its type, lock and roles below (#260): the isolated cable, or the only one. */
  detail?: boolean;
}) {
  const store = routingStore.getState();
  return (
    <li className="flex flex-col">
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
            {waypointIds.length > 0 && (
              <Badge
                variant="secondary"
                data-pin-badge={waypointIds.length}
                aria-label={
                  waypointIds.length === 1
                    ? t("pins.badgeOne")
                    : t("pins.badge", { count: waypointIds.length })
                }
                className="h-4 gap-1 px-1 text-[10px]"
              >
                <HugeiconsIcon icon={LockIcon} className="size-2.5" />
                {waypointIds.length}
              </Badge>
            )}
            <Muted className="ml-auto text-xs tabular-nums">{row.length}</Muted>
          </span>
          <Muted className="truncate text-xs">
            {row.from} → {row.to}
          </Muted>
        </span>
      </button>
      {waypointIds.length > 0 && (
        <span className="flex items-center gap-2 pl-6 text-xs">
          <Muted className="text-xs">
            {waypointIds.length === 1 ? t("pins.badgeOne") : t("pins.badge", { count: waypointIds.length })}
          </Muted>
          <Tip text={t("pins.removeAllTitle")}>
            <Button
              variant="ghost"
              size="xs"
              className="h-5 px-1.5"
              onClick={() => removeWaypoints(waypointIds)}
            >
              {t("pins.removeAll")}
            </Button>
          </Tip>
        </span>
      )}
      {detail && <CableTypeSection cableId={row.cableId} />}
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
      {pick?.kind === "waypoint" && <WaypointSection pick={pick} />}
      {pick?.kind === "box" && <BoxSection boxId={pick.id} />}
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label={t("routePick.cables")}>
        {rows.map((row) => (
          <Row
            key={row.cableId}
            row={row}
            isolated={isolated === row.cableId}
            waypointIds={plan.waypoints.filter((w) => w.cableId === row.cableId).map((w) => w.id)}
            detail={rows.length === 1 || isolated === row.cableId}
          />
        ))}
      </ul>
    </InspectorPanel>
  );
}

const WAYPOINT_RULES = ["route-through-keep-out", "waypoint-has-no-cable"];

/**
 * A picked Waypoint (#190): how to move or remove it, Remove Waypoint, and its Warnings (Route
 * through keep-out, Waypoint has no cable) with their fix, Delete Waypoint.
 */
function WaypointSection({ pick }: { pick: Extract<RoutePick, { kind: "waypoint" }> }) {
  const plan = useSession((s) => s.plan);
  // A moved Drop (#191): its ceiling Waypoints are put back as one.
  const drop = plan?.waypoints.some((w) => pick.ids.includes(w.id) && w.end !== undefined) === true;
  const entries = useWarningEntries().filter(
    (e) =>
      WAYPOINT_RULES.includes(e.warning.ruleId) && e.warning.objectIds.some((id) => pick.ids.includes(id)),
  );
  const seen = new Set<string>();
  const warnings = entries.filter((e) => !seen.has(e.warning.ruleId) && seen.add(e.warning.ruleId));
  return (
    <div className="flex flex-col gap-2">
      {warnings.map((e) => (
        <Alert key={e.key} variant="destructive" data-waypoint-warning={e.warning.ruleId}>
          <AlertTitle>{e.text}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-1.5">
            {t(e.warning.ruleId === "waypoint-has-no-cable" ? "pins.noCableText" : "pins.keepOutText")}
            <Button variant="outline" size="xs" onClick={() => removeWaypoints(pick.ids)}>
              {t("pins.deleteWaypoint")}
            </Button>
          </AlertDescription>
        </Alert>
      ))}
      <Muted className="text-xs">
        {drop
          ? t("pins.drillHelp")
          : t("pins.waypointHelp", {
              key: displayKeys(
                BINDINGS.find((b) => b.id === "edit.delete")!,
                currentPlatform(),
              ),
            })}
      </Muted>
      <div>
        {drop ? (
          <Tip text={t("pins.putBackTitle")}>
            <Button variant="outline" size="xs" onClick={() => removeWaypoints(pick.ids)}>
              {t("pins.putBack")}
            </Button>
          </Tip>
        ) : (
          <Button variant="outline" size="xs" onClick={() => removeWaypoints(pick.ids)}>
            {t("pins.removeWaypoint")}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * A picked Room junction box (#191): how to drag it and its Drill point; once moved, "Moved by
 * you, so locked here" with Unlock (a proposed box only: a box you placed stays where you put it).
 */
function BoxSection({ boxId }: { boxId: string }) {
  const box = useSession((s) => s.plan?.boxes.find((b) => b.id === boxId));
  if (box === undefined) return null;
  return (
    <div className="flex flex-col gap-2">
      {box.moved === true && (
        <div data-box-moved="" className="flex items-center gap-2 text-xs">
          <HugeiconsIcon icon={LockIcon} className="size-3.5 shrink-0" />
          <span className="flex-1">{t("pins.boxMovedByYou")}</span>
          <Tip text={t("pins.unlockTitle")}>
            <Button variant="outline" size="xs" onClick={() => unlockBox(boxId)}>
              {t("pins.unlock")}
            </Button>
          </Tip>
        </div>
      )}
      <Muted className="text-xs">{t("pins.boxHelp")}</Muted>
    </div>
  );
}
