import { meterLoads, type MeterId, type Plan } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t } from "../messages/t.ts";
import { count } from "./CircuitCard.tsx";
import { meterName } from "./protection.ts";

/**
 * One head per Meter above the Circuit groups: its name, main fuse and Circuit count; a click shows
 * its phases in the Inspector. #271 grows each head into the Meter's board strip (main switch, SPD,
 * RCD brackets of Circuit chips, phase bars).
 */
export function MeterHeads({
  plan,
  picked,
  onPick,
}: {
  plan: Plan;
  picked: MeterId | null;
  onPick: (meterId: MeterId) => void;
}) {
  const loads = meterLoads(plan);
  return (
    <nav aria-label={t("protection.meters")} className="flex flex-wrap gap-2 px-6 pb-4">
      {plan.meters.map((meter) => {
        const load = loads.get(meter.id);
        return (
          <Button
            key={meter.id}
            variant="outline"
            size="lg"
            aria-label={t("protection.meterHead", { meter: meterName(meter.id) })}
            aria-pressed={picked === meter.id}
            className={cn("gap-2 px-3 text-[13px]", picked === meter.id && "border-foreground/70 bg-muted")}
            onClick={() => onPick(meter.id)}
          >
            <span className="font-semibold">
              {t("protection.meterTitle", { meter: meterName(meter.id) })}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {t(meter.phases === 3 ? "protection.meterHeadFuse3" : "protection.meterHeadFuse1", {
                fuse: meter.mainFuseA,
              })}
              {" · "}
              {count(load?.circuitIds.length ?? 0, "circuits.countOne", "circuits.count")}
            </span>
          </Button>
        );
      })}
    </nav>
  );
}
