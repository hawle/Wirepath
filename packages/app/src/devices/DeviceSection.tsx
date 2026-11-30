import type { Edit, Plan } from "@wirepath/engine";
import { t, type MessageKey } from "../messages/t.ts";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";
import { CatalogNote } from "../ui/CatalogNote.tsx";
import fields from "../ui/Field.module.css";
import { LengthInput } from "../ui/LengthInput.tsx";
import { NumberInput } from "../ui/NumberInput.tsx";
import controls from "../tools/opening/openingControls.module.css";
import styles from "../workbench/Inspector.module.css";

type Device = Plan["devices"][number];
type DeviceType = Plan["catalog"]["deviceTypes"][number];
type Changes = Extract<Edit, { type: "updateDevice" }>["changes"];
type Overrides = NonNullable<Changes["overrides"]>;

/** The catalog values a device may override (the schema keeps them on the device, beside its type). */
type OverrideKey = keyof Overrides & keyof DeviceType & keyof Device;

/** Whether a selection is devices only (the inspector then shows this section). */
export const isDeviceSelection = (selection: readonly SelectionItem[]): boolean =>
  selection.length > 0 && selection.every((item) => item.kind === "device");

/** The name of a Space, or its ID when it has gone. */
const spaceName = (plan: Plan, spaceId: string) => plan.spaces.find((s) => s.id === spaceId)?.name ?? spaceId;

/**
 * The selected devices: type, mount and room, where each is (X and Y for a ceiling device; the
 * offset along its face and the height above the floor for a wall device), and the catalog values
 * the device may override: gangs, design load, continuous, IP rating, dedicated, direct and
 * ending. A catalog value shows in grey; an override shows in ink with a dot, the catalog value
 * and a Reset. A refused value (past the end of the face, inside an Opening) shows in the status
 * bar and changes nothing. With several devices of one type selected, a change applies to all of
 * them as one undo step; their position fields give way to a shared height.
 */
export function DeviceSection() {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  const applyEdit = useSession((s) => s.applyEdit);
  if (plan === null) return null;

  const selected = selection.flatMap((item) => plan.devices.filter((d) => d.id === item.id));
  const first = selected[0];
  if (first === undefined) return null;
  const type = plan.catalog.deviceTypes.find((d) => d.id === first.type);
  const sameType = selected.every((d) => d.type === first.type);
  const unit = plan.preferences.lengthUnit;
  const several = selected.length > 1;

  const update = (changes: Changes) => {
    const edits: Edit[] = selected.map((d) => ({ type: "updateDevice", deviceId: d.id, changes }));
    toolStatus.getState().setRefusal(applyEdit(edits.length === 1 ? edits[0]! : { type: "batch", edits }));
  };
  const override = (overrides: Overrides) => update({ overrides });

  /** The catalog's value of a field, the device's own when it has one. */
  const valueOf = <K extends OverrideKey>(key: K): NonNullable<Device[K]> =>
    (first[key] ?? type?.[key]) as NonNullable<Device[K]>;
  const overridden = (key: OverrideKey) => selected.some((d) => d[key] !== undefined);
  const note = (key: OverrideKey, catalog: string) =>
    type === undefined ? null : (
      <CatalogNote overridden={overridden(key)} catalog={catalog} onReset={() => override({ [key]: null })} />
    );
  const yesNo = (value: boolean) => t(value ? "device.yes" : "device.no");

  const numberField = (
    key: "gangs" | "designLoadW" | "ipRating",
    label: string,
    validate: (n: number) => boolean,
  ) => (
    <>
      <div className={fields.field}>
        <label htmlFor={`device-${key}`}>{label}</label>
        <NumberInput
          id={`device-${key}`}
          label={label}
          value={valueOf(key)}
          inherited={!overridden(key)}
          validate={validate}
          onCommit={(n) => override({ [key]: n })}
        />
      </div>
      {type !== undefined && note(key, String(type[key]))}
    </>
  );

  const flagField = (key: "continuous" | "dedicated" | "direct", label: string) => (
    <>
      <div className={fields.field}>
        <label htmlFor={`device-${key}`}>{label}</label>
        <input
          id={`device-${key}`}
          type="checkbox"
          className={overridden(key) ? undefined : fields.inherited}
          checked={valueOf(key)}
          onChange={(e) => override({ [key]: e.target.checked })}
        />
      </div>
      {type !== undefined && note(key, yesNo(type[key]))}
    </>
  );

  const ending = valueOf("ending");
  const mounts = new Set(selected.map((d) => d.mount));
  const wallLike = selected.every((d) => d.mount !== "ceiling");

  return (
    <section className={styles.panel} aria-label={t("device.section")}>
      <div className={styles.head}>
        <h2>{several ? t("device.count", { count: selected.length }) : (type?.name ?? first.type)}</h2>
        {mounts.size === 1 && (
          <span className={styles.muted}>{t(`device.mount.${first.mount}` as MessageKey)}</span>
        )}
      </div>
      {!sameType ? (
        <p className={styles.muted}>{t("device.mixedTypes")}</p>
      ) : (
        <div className={styles.stack}>
          {!several && (
            <div className={fields.field}>
              <span className={styles.muted}>{t("device.inSpace")}</span>
              <span>{spaceName(plan, first.spaceId)}</span>
            </div>
          )}
          {first.mount === "ceiling" && !several && (
            <>
              <div className={fields.field}>
                <label htmlFor="device-x">{t("device.x")}</label>
                <LengthInput
                  id="device-x"
                  label={t("device.x")}
                  valueMm={first.position.x}
                  unit={unit}
                  onCommit={(x) => update({ position: { x, y: first.position.y } })}
                />
              </div>
              <div className={fields.field}>
                <label htmlFor="device-y">{t("device.y")}</label>
                <LengthInput
                  id="device-y"
                  label={t("device.y")}
                  valueMm={first.position.y}
                  unit={unit}
                  onCommit={(y) => update({ position: { x: first.position.x, y } })}
                />
              </div>
              <p className={styles.muted}>{t("device.atCeiling")}</p>
            </>
          )}
          {first.mount !== "ceiling" && wallLike && (
            <>
              {!several && (
                <div className={fields.field}>
                  <label htmlFor="device-offset">{t("device.offset")}</label>
                  <LengthInput
                    id="device-offset"
                    label={t("device.offset")}
                    valueMm={first.offsetMm}
                    unit={unit}
                    validate={(mm) => mm >= 0}
                    onCommit={(offsetMm) => update({ offsetMm })}
                  />
                </div>
              )}
              <div className={fields.field}>
                <label htmlFor="device-height">{t("device.height")}</label>
                <LengthInput
                  id="device-height"
                  label={t("device.height")}
                  valueMm={first.heightMm}
                  unit={unit}
                  validate={(mm) => mm >= 0}
                  onCommit={(heightMm) => update({ heightMm })}
                />
              </div>
              {!several && (
                <div className={fields.field}>
                  <span className={styles.muted}>{t("device.onFace")}</span>
                  <span>{first.wallFaceId}</span>
                </div>
              )}
            </>
          )}
          {(type?.kind === "socket" || type?.kind === "switch") &&
            numberField("gangs", t("device.gangs"), (n) => n >= 1 && n <= 4)}
          {numberField("designLoadW", t("device.designLoad"), () => true)}
          {flagField("continuous", t("device.continuous"))}
          {numberField("ipRating", t("device.ipRating"), () => true)}
          {flagField("dedicated", t("device.dedicated"))}
          {flagField("direct", t("device.direct"))}
          <div className={controls.row} role="group" aria-label={t("device.ending")}>
            <span className={styles.muted}>{t("device.ending")}</span>
            <span className={controls.seg}>
              {(["socket", "hardwired"] as const).map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-pressed={ending === e}
                  onClick={() => override({ ending: e })}
                >
                  {t(`device.ending.${e}`)}
                </button>
              ))}
            </span>
          </div>
          {type !== undefined && note("ending", t(`device.ending.${type.ending}`))}
        </div>
      )}
    </section>
  );
}
