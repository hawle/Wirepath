import type { Edit, Plan } from "@wirepath/engine";
import { t, type MessageKey } from "../messages/t.ts";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";
import fields from "../ui/Field.module.css";
import { LengthInput } from "../ui/LengthInput.tsx";
import styles from "../workbench/Inspector.module.css";

type Changes = Extract<Edit, { type: "updateDevice" }>["changes"];

/** Whether a selection is exactly one device (the inspector then shows this section). */
export const isDeviceSelection = (selection: readonly SelectionItem[]): boolean =>
  selection.length === 1 && selection[0]!.kind === "device";

/** The name of a Space, or its ID when it has gone. */
const spaceName = (plan: Plan, spaceId: string) => plan.spaces.find((s) => s.id === spaceId)?.name ?? spaceId;

/**
 * The selected device: its type, mount and room, and where it is: X and Y for a ceiling device
 * (it sits at the Level's ceiling), the offset along its face and the height above the floor for a
 * wall device. A refused value (past the end of the face, inside an Opening) shows in the status
 * bar and changes nothing. Catalog overrides and several devices at once come later.
 */
export function DeviceSection() {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  const applyEdit = useSession((s) => s.applyEdit);
  if (plan === null || !isDeviceSelection(selection)) return null;
  const device = plan.devices.find((d) => d.id === selection[0]!.id);
  if (device === undefined) return null;
  const type = plan.catalog.deviceTypes.find((d) => d.id === device.type);
  const unit = plan.preferences.lengthUnit;

  const update = (changes: Changes) => {
    toolStatus.getState().setRefusal(applyEdit({ type: "updateDevice", deviceId: device.id, changes }));
  };

  return (
    <section className={styles.panel} aria-label={t("device.section")}>
      <div className={styles.head}>
        <h2>{type?.name ?? device.type}</h2>
        <span className={styles.muted}>{t(`device.mount.${device.mount}` as MessageKey)}</span>
      </div>
      <div className={styles.stack}>
        <div className={fields.field}>
          <span className={styles.muted}>{t("device.inSpace")}</span>
          <span>{spaceName(plan, device.spaceId)}</span>
        </div>
        {device.mount === "ceiling" ? (
          <>
            <div className={fields.field}>
              <label htmlFor="device-x">{t("device.x")}</label>
              <LengthInput
                id="device-x"
                label={t("device.x")}
                valueMm={device.position.x}
                unit={unit}
                onCommit={(x) => update({ position: { x, y: device.position.y } })}
              />
            </div>
            <div className={fields.field}>
              <label htmlFor="device-y">{t("device.y")}</label>
              <LengthInput
                id="device-y"
                label={t("device.y")}
                valueMm={device.position.y}
                unit={unit}
                onCommit={(y) => update({ position: { x: device.position.x, y } })}
              />
            </div>
            <p className={styles.muted}>{t("device.atCeiling")}</p>
          </>
        ) : (
          <>
            <div className={fields.field}>
              <label htmlFor="device-offset">{t("device.offset")}</label>
              <LengthInput
                id="device-offset"
                label={t("device.offset")}
                valueMm={device.offsetMm}
                unit={unit}
                validate={(mm) => mm >= 0}
                onCommit={(offsetMm) => update({ offsetMm })}
              />
            </div>
            <div className={fields.field}>
              <label htmlFor="device-height">{t("device.height")}</label>
              <LengthInput
                id="device-height"
                label={t("device.height")}
                valueMm={device.heightMm}
                unit={unit}
                validate={(mm) => mm >= 0}
                onCommit={(heightMm) => update({ heightMm })}
              />
            </div>
            <div className={fields.field}>
              <span className={styles.muted}>{t("device.onFace")}</span>
              <span>{device.wallFaceId}</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
