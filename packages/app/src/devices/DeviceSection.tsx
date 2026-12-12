import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { isGangedKind, type Edit, type Plan } from "@wirepath/engine";
import { InspectorChoice, InspectorPanel, InspectorRow, Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { t, type MessageKey } from "../messages/t.ts";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import { toolStatus } from "../tools/status.ts";
import { CatalogNote } from "../ui/CatalogNote.tsx";
import { LengthInput } from "../ui/LengthInput.tsx";
import { NumberInput } from "../ui/NumberInput.tsx";
import { Tip } from "../ui/Tip.tsx";
import { IpRatingField } from "./IpRatingField.tsx";
import { SwitchLinksSection } from "./SwitchLinksSection.tsx";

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
 * them as one undo step; their position fields give way to a shared height. One switch shows its
 * Switch links under its room (`SwitchLinksSection`).
 *
 * `deviceIds` edits those devices instead of the selection (one member of a selected Device
 * group, opened from the group's section); `onBack` then shows a back button in the heading.
 */
export function DeviceSection({
  deviceIds,
  onBack,
}: { deviceIds?: readonly string[]; onBack?: () => void } = {}) {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  const applyEdit = useSession((s) => s.applyEdit);
  if (plan === null) return null;

  const ids = deviceIds ?? selection.map((item) => item.id);
  const selected = ids.flatMap((id) => plan.devices.filter((d) => d.id === id));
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

  const numberField = (key: "gangs" | "designLoadW", label: string, validate: (n: number) => boolean) => (
    <>
      <InspectorRow label={label} htmlFor={`device-${key}`}>
        <NumberInput
          id={`device-${key}`}
          label={label}
          value={valueOf(key)}
          inherited={!overridden(key)}
          validate={validate}
          onCommit={(n) => override({ [key]: n })}
        />
      </InspectorRow>
      {type !== undefined && note(key, String(type[key]))}
    </>
  );

  const flagField = (key: "continuous" | "dedicated" | "direct", label: string) => (
    <>
      <InspectorRow label={label} htmlFor={`device-${key}`}>
        <Checkbox
          id={`device-${key}`}
          aria-label={label}
          // A catalog value reads dimmer than an override.
          className={overridden(key) ? undefined : "opacity-60"}
          checked={valueOf(key)}
          onCheckedChange={(checked) => override({ [key]: checked })}
        />
      </InspectorRow>
      {type !== undefined && note(key, yesNo(type[key]))}
    </>
  );

  const ending = valueOf("ending");
  const mounts = new Set(selected.map((d) => d.mount));
  const wallLike = selected.every((d) => d.mount !== "ceiling");

  return (
    <InspectorPanel
      aria-label={t("device.section")}
      title={
        <span className="flex items-center gap-1">
          {onBack !== undefined && (
            <Tip text={t("device.backToGroupHint")}>
              <Button variant="ghost" size="icon-sm" aria-label={t("device.backToGroup")} onClick={onBack}>
                <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />
              </Button>
            </Tip>
          )}
          {several ? t("device.count", { count: selected.length }) : (type?.name ?? first.type)}
        </span>
      }
      action={mounts.size === 1 ? <Muted>{t(`device.mount.${first.mount}` as MessageKey)}</Muted> : undefined}
    >
      {!sameType ? (
        <p className="m-0 text-muted-foreground">{t("device.mixedTypes")}</p>
      ) : (
        <>
          {!several && (
            <InspectorRow label={t("device.inSpace")}>
              <span>{spaceName(plan, first.spaceId)}</span>
            </InspectorRow>
          )}
          {!several && type?.kind === "switch" && <SwitchLinksSection key={first.id} deviceId={first.id} />}
          {first.mount === "ceiling" && !several && (
            <>
              <InspectorRow label={t("device.x")} htmlFor="device-x">
                <LengthInput
                  id="device-x"
                  label={t("device.x")}
                  valueMm={first.position.x}
                  unit={unit}
                  onCommit={(x) => update({ position: { x, y: first.position.y } })}
                />
              </InspectorRow>
              <InspectorRow label={t("device.y")} htmlFor="device-y">
                <LengthInput
                  id="device-y"
                  label={t("device.y")}
                  valueMm={first.position.y}
                  unit={unit}
                  onCommit={(y) => update({ position: { x: first.position.x, y } })}
                />
              </InspectorRow>
              <p className="m-0 text-muted-foreground">{t("device.atCeiling")}</p>
            </>
          )}
          {first.mount !== "ceiling" && wallLike && (
            <>
              {!several && (
                <InspectorRow label={t("device.offset")} htmlFor="device-offset">
                  <LengthInput
                    id="device-offset"
                    label={t("device.offset")}
                    valueMm={first.offsetMm}
                    unit={unit}
                    validate={(mm) => mm >= 0}
                    onCommit={(offsetMm) => update({ offsetMm })}
                  />
                </InspectorRow>
              )}
              <InspectorRow label={t("device.height")} htmlFor="device-height">
                <LengthInput
                  id="device-height"
                  label={t("device.height")}
                  valueMm={first.heightMm}
                  unit={unit}
                  validate={(mm) => mm >= 0}
                  onCommit={(heightMm) => update({ heightMm })}
                />
              </InspectorRow>
              {!several && (
                <InspectorRow label={t("device.onFace")}>
                  <span>{first.wallFaceId}</span>
                </InspectorRow>
              )}
            </>
          )}
          {isGangedKind(type?.kind) && numberField("gangs", t("device.gangs"), (n) => n >= 1 && n <= 4)}
          {numberField("designLoadW", t("device.designLoad"), () => true)}
          {flagField("continuous", t("device.continuous"))}
          <IpRatingField
            overrides={selected.map((d) => d.ipRating)}
            typeRating={type?.ipRating}
            onPick={(rating) => override({ ipRating: rating })}
          />
          {type !== undefined && note("ipRating", `IP${type.ipRating}`)}
          {flagField("dedicated", t("device.dedicated"))}
          {flagField("direct", t("device.direct"))}
          <InspectorChoice
            label={t("device.ending")}
            value={ending}
            options={(["socket", "hardwired"] as const).map((e) => ({
              value: e,
              label: t(`device.ending.${e}`),
            }))}
            onChange={(e) => override({ ending: e })}
          />
          {type !== undefined && note("ending", t(`device.ending.${type.ending}`))}
        </>
      )}
    </InspectorPanel>
  );
}
