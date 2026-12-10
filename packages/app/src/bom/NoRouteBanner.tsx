import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Bom, Plan } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { circuitColors } from "../circuits/colors.ts";
import { t } from "../messages/t.ts";
import { endName } from "../routing/routePick.ts";
import { CircuitChip } from "./CircuitChip.tsx";
import { showCableOnPlan } from "./showOnPlan.ts";

/** "N cables have no route and are not counted": each unrouted cable with Show on plan. */
export function NoRouteBanner({ bom, plan }: { bom: Bom; plan: Plan }) {
  const n = bom.unrouted.length;
  if (n === 0) return null;
  const colors = circuitColors(plan);
  const label = new Map(plan.circuits.map((c) => [c.id, c.label]));
  return (
    <div role="note" className="rounded-lg bg-warning/10 px-3 py-2.5 text-[13px] ring-1 ring-warning/30">
      <p className="flex items-center gap-2 font-medium">
        <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="size-4 text-warning" />
        {n === 1 ? t("bom.noRoute") : t("bom.noRoutes", { count: n })}
      </p>
      <ul className="mt-1.5 flex flex-col gap-1 pl-6">
        {bom.unrouted.map((cable) => (
          <li key={cable.cableId} className="flex items-center gap-2">
            <CircuitChip
              label={label.get(cable.circuitId) ?? "?"}
              color={colors.get(cable.circuitId) ?? "#888"}
            />
            <span className="min-w-0 truncate">
              {t("bom.ends", { from: endName(plan, cable.from), to: endName(plan, cable.to) })}
            </span>
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => showCableOnPlan(plan, cable.cableId)}
            >
              {t("bom.showOnPlan")}
            </Button>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 pl-6 text-xs text-muted-foreground">{t("bom.noRouteHint")}</p>
    </div>
  );
}
