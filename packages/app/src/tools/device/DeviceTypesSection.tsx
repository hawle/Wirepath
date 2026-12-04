import type { Plan } from "@wirepath/engine";
import { useStore } from "zustand";
import { InspectorPanel, Muted } from "@/components/inspector";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DeviceSymbol } from "../../devices/symbols.tsx";
import { t, type MessageKey } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { hasMainBoard } from "./placement.ts";
import { armedDeviceType, deviceOptions } from "./state.ts";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

const KIND_ORDER: readonly DeviceType["kind"][] = ["board", "socket", "switch", "light", "appliance"];

/** The catalog's device types by kind, in the order of KIND_ORDER; a kind with no type is left out. */
function groupByKind(types: readonly DeviceType[]): { kind: DeviceType["kind"]; types: DeviceType[] }[] {
  return KIND_ORDER.flatMap((kind) => {
    const ofKind = types.filter((d) => d.kind === kind);
    return ofKind.length === 0 ? [] : [{ kind, types: ofKind }];
  });
}

/** With the Device tool armed: the catalog's device types to pick from, grouped by kind. */
export function DeviceTypesSection() {
  const tool = useSession((s) => s.tool);
  const plan = useSession((s) => s.plan);
  const typeId = useStore(deviceOptions, (s) => s.typeId);
  const setType = useStore(deviceOptions, (s) => s.setType);
  if (tool !== "device" || plan === null) return null;
  const armed = armedDeviceType(plan, typeId);
  const unit = plan.preferences.lengthUnit;
  const boardPlaced = hasMainBoard(plan);

  return (
    <InspectorPanel aria-label={t("device.types")} title={t("device.types")}>
      {armed === undefined ? (
        <p className="m-0 text-muted-foreground">{t("device.noTypes")}</p>
      ) : (
        groupByKind(plan.catalog.deviceTypes).map((group) => (
          <div key={group.kind} className="flex flex-col gap-1">
            <h3 className="m-0 text-xs font-normal text-muted-foreground">
              {t(`device.group.${group.kind}` as MessageKey)}
            </h3>
            <ToggleGroup
              aria-label={t(`device.group.${group.kind}` as MessageKey)}
              variant="outline"
              spacing={1}
              orientation="vertical"
              className="w-full"
              value={group.types.some((x) => x.id === armed.id) ? [armed.id] : []}
              onValueChange={(next) => {
                // Re-clicking the armed type re-arms it, as a plain button did.
                setType(next.find((v) => v !== armed.id) ?? armed.id);
              }}
            >
              {group.types.map((type) => (
                <ToggleGroupItem
                  key={type.id}
                  value={type.id}
                  className="h-auto justify-start gap-2 py-1.5 text-left aria-pressed:border-primary"
                  // A project has exactly one main board: its entry greys out once it is placed.
                  disabled={type.kind === "board" && boardPlaced}
                  title={type.kind === "board" && boardPlaced ? t("device.boardPlaced") : undefined}
                >
                  <svg className="size-5.5 shrink-0" viewBox="-12 -16 24 24" aria-hidden="true">
                    <DeviceSymbol type={type} />
                  </svg>
                  <span>{type.name}</span>
                  <Muted className="ml-auto">
                    {type.mounts[0] === "ceiling" || type.wallHeightMm === undefined
                      ? t("device.ceilingMount")
                      : t("device.atHeight", { height: formatLength(type.wallHeightMm, unit) })}
                  </Muted>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ))
      )}
    </InspectorPanel>
  );
}
