import { Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { METER_IDS, type Meter, type MeterId } from "@wirepath/engine";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { meterName } from "../circuits/protection.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";
import { Tip } from "../ui/Tip.tsx";
import { TextInput } from "../ui/TextInput.tsx";

/** A main fuse for display: "25 A". */
export const formatAmpsRating = (a: number) => t("units.amps", { value: a });

/** A typed main fuse ("25", "25 A", "25A"): a whole number of amps above zero, or null. */
export function parseAmpsRating(text: string): number | null {
  const match = /^\s*(\d+)\s*(?:A)?\s*$/i.exec(text);
  const value = match === null ? null : Number(match[1]);
  return value === null || value <= 0 ? null : value;
}

function MeterRow({ meter }: { meter: Meter }) {
  const applyEdit = useSession((s) => s.applyEdit);
  const name = meterName(meter.id);
  const edit = (changes: { phases?: 1 | 3; mainFuseA?: number }) =>
    toolStatus.getState().setRefusal(applyEdit({ type: "setMeter", meterId: meter.id, ...changes }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_8rem_7rem_2rem] items-center gap-2" data-meter={meter.id}>
      <span className="font-medium">{name}</span>
      <NativeSelect
        size="sm"
        aria-label={t("supplySettings.phasesOf", { meter: name })}
        value={String(meter.phases)}
        onChange={(e) => edit({ phases: Number(e.target.value) as 1 | 3 })}
      >
        <NativeSelectOption value="1">{t("supplySettings.onePhase")}</NativeSelectOption>
        <NativeSelectOption value="3">{t("supplySettings.threePhase")}</NativeSelectOption>
      </NativeSelect>
      <TextInput
        label={t("supplySettings.fuseOf", { meter: name })}
        value={formatAmpsRating(meter.mainFuseA)}
        onCommit={(text) => {
          const next = parseAmpsRating(text);
          if (next !== null && next !== meter.mainFuseA) edit({ mainFuseA: next });
        }}
      />
      {meter.id === "main" ? (
        <span />
      ) : (
        <Tip text={t("supplySettings.removeTip")}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("supplySettings.remove", { meter: name })}
            onClick={() =>
              toolStatus.getState().setRefusal(applyEdit({ type: "removeMeter", meterId: meter.id }))
            }
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
          </Button>
        </Tip>
      )}
    </div>
  );
}

/**
 * The Supply section of Project settings (PRD #256 story 53): the Meters feeding the main board.
 * The main Meter is always there; Night, H-tariff and Other can be added, each with its phases and
 * main fuse. Each change is one Plan edit; a removed Meter's Circuits go back to the main Meter.
 */
export function SupplySettingsSection() {
  const meters = useSession((s) => s.plan?.meters);
  const applyEdit = useSession((s) => s.applyEdit);
  if (meters === undefined) return null;
  const missing = METER_IDS.filter((id): id is Exclude<MeterId, "main"> => !meters.some((m) => m.id === id));
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">{t("supplySettings.description")}</p>
      <section aria-label={t("supplySettings.meters")} className="grid gap-2">
        <div className="grid grid-cols-[minmax(0,1fr)_8rem_7rem_2rem] gap-2 text-xs text-muted-foreground">
          <span>{t("supplySettings.meter")}</span>
          <span>{t("supplySettings.phases")}</span>
          <span>{t("supplySettings.mainFuse")}</span>
        </div>
        {meters.map((meter) => (
          <MeterRow key={meter.id} meter={meter} />
        ))}
      </section>
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {missing.map((id) => (
            <Button
              key={id}
              variant="outline"
              size="sm"
              className="gap-1.5"
              aria-label={t("supplySettings.add", { meter: meterName(id) })}
              onClick={() => toolStatus.getState().setRefusal(applyEdit({ type: "addMeter", meterId: id }))}
            >
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
              {meterName(id)}
            </Button>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("supplySettings.moveHint")}</p>
    </div>
  );
}
