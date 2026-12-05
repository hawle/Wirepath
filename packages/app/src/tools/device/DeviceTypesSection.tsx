import type { Plan } from "@wirepath/engine";
import { useStore } from "zustand";
import { InspectorPanel, InspectorPicker, InspectorPickerItem } from "@/components/inspector";
import { DeviceGlyph } from "../../devices/DeviceGlyph.tsx";
import { t, type MessageKey } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { Tip } from "../../ui/Tip.tsx";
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
            <InspectorPicker
              label={t(`device.group.${group.kind}` as MessageKey)}
              value={group.types.some((x) => x.id === armed.id) ? armed.id : undefined}
              // Re-picking the armed type re-arms it, as a plain button did.
              onPick={(id) => setType(id)}
            >
              {group.types.map((type) => {
                const item = (
                  <InspectorPickerItem
                    key={type.id}
                    value={type.id}
                    glyph={<DeviceGlyph type={type} />}
                    meta={
                      type.mounts[0] === "ceiling" || type.wallHeightMm === undefined
                        ? t("device.ceilingMount")
                        : t("device.atHeight", { height: formatLength(type.wallHeightMm, unit) })
                    }
                    // A project has exactly one main board: its entry greys out once it is placed.
                    disabled={type.kind === "board" && boardPlaced}
                  >
                    {type.name}
                  </InspectorPickerItem>
                );
                // A disabled button gets no pointer events, so the Tooltip hangs on a wrapper.
                return type.kind === "board" && boardPlaced ? (
                  <Tip key={type.id} text={t("device.boardPlaced")}>
                    <span className="block">{item}</span>
                  </Tip>
                ) : (
                  item
                );
              })}
            </InspectorPicker>
          </div>
        ))
      )}
    </InspectorPanel>
  );
}
