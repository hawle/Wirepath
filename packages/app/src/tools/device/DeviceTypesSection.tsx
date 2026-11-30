import type { Plan } from "@wirepath/engine";
import { useStore } from "zustand";
import { DeviceSymbol } from "../../devices/symbols.tsx";
import symbols from "../../devices/devices.module.css";
import { t, type MessageKey } from "../../messages/t.ts";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import styles from "../../workbench/Inspector.module.css";
import controls from "../opening/openingControls.module.css";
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
    <section className={styles.panel} aria-label={t("device.types")}>
      <div className={styles.head}>
        <h2>{t("device.types")}</h2>
      </div>
      {armed === undefined ? (
        <p className={styles.muted}>{t("device.noTypes")}</p>
      ) : (
        groupByKind(plan.catalog.deviceTypes).map((group) => (
          <div
            key={group.kind}
            className={styles.stack}
            role="group"
            aria-label={t(`device.group.${group.kind}` as MessageKey)}
          >
            <h3 className={styles.muted}>{t(`device.group.${group.kind}` as MessageKey)}</h3>
            <ul className={controls.chips}>
              {group.types.map((type) => (
                <li key={type.id}>
                  <button
                    type="button"
                    className={controls.chip}
                    aria-pressed={type.id === armed.id}
                    // A project has exactly one main board: its entry greys out once it is placed.
                    disabled={type.kind === "board" && boardPlaced}
                    title={type.kind === "board" && boardPlaced ? t("device.boardPlaced") : undefined}
                    onClick={() => setType(type.id)}
                  >
                    <svg className={symbols.chipSymbol} viewBox="-12 -16 24 24" aria-hidden="true">
                      <DeviceSymbol type={type} />
                    </svg>
                    <span>{type.name}</span>
                    <span className={styles.muted}>
                      {type.mounts[0] === "ceiling" || type.wallHeightMm === undefined
                        ? t("device.ceilingMount")
                        : t("device.atHeight", { height: formatLength(type.wallHeightMm, unit) })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
