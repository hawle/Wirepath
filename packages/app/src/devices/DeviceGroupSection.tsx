import { Delete02Icon, PencilEdit01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import {
  alignedGroup,
  FRAME_POSITIONS,
  groupMembers,
  groupPlacements,
  isGangedKind,
  isGroupableType,
  withDeviceType,
  type AlignRefusal,
  type DeviceGroup,
  type DeviceGroupAlignment,
  type Edit,
  type GroupMoveRefusal,
  type Plan,
  type WallDevice,
} from "@wirepath/engine";
import { InspectorChoice, InspectorError, InspectorPanel, InspectorRow, Muted } from "@/components/inspector";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { t } from "../messages/t.ts";
import type { SelectionItem } from "../session/selection.ts";
import { useSession } from "../session/store.ts";
import { Tip } from "../ui/Tip.tsx";
import { LengthInput } from "../ui/LengthInput.tsx";
import { NumberInput } from "../ui/NumberInput.tsx";
import { DeviceGlyph } from "./DeviceGlyph.tsx";
import { DeviceSection } from "./DeviceSection.tsx";
import { selectedGroup } from "./groupSelection.ts";

/** Whether the selection is one whole Device group (the Inspector then shows this section). */
export const isGroupSelection = (selection: readonly SelectionItem[], plan: Plan): boolean =>
  selectedGroup(selection, plan) !== undefined;

/** What the section says for a group edit the engine refuses, as placing does (placement.ts). */
const ALIGN_REFUSALS: Record<AlignRefusal, () => string> = {
  "frame-full": () => t("deviceGroup.refuse.frameFull", { count: FRAME_POSITIONS }),
  "no-room": () => t("deviceGroup.refuse.noRoom"),
};
const MOVE_REFUSALS: Record<GroupMoveRefusal, () => string> = {
  "frame-full": ALIGN_REFUSALS["frame-full"],
  overlap: () => t("deviceGroup.refuse.overlap"),
};

/** Why the engine would refuse laying `group` out as `alignment`, in the catalog's words; null when it would not. */
export function alignmentRefusal(
  plan: Plan,
  group: DeviceGroup,
  alignment: DeviceGroupAlignment,
): string | null {
  if (alignment === group.alignment) return null;
  const laid = alignedGroup(plan, group, alignment);
  return laid.ok ? null : ALIGN_REFUSALS[laid.reason]();
}

/**
 * Why the engine would refuse a member of `group` changed to `updated` (its height, gangs or type),
 * as its group follows it (`groupPlacements`), in the catalog's words; null when it would not.
 */
export function memberRefusal(plan: Plan, group: DeviceGroup, updated: WallDevice): string | null {
  const laid = groupPlacements(plan, group, updated);
  return laid.ok ? null : MOVE_REFUSALS[laid.reason]();
}

/**
 * A selected Device group: its Alignment (Horizontal | Vertical; switching lays the members out
 * again), its members in slot order (symbol, catalog type, gangs for a socket or switch, the
 * height: one shared height for Horizontal, one per member for Vertical, and Delete) and Ungroup.
 * Editing a member changes only that device; deleting one leaves the others where they are (a
 * group left with one is a plain device again). A refusal (a height that overlaps another member,
 * a frame past its positions) shows under the controls and changes nothing. A member's Edit
 * opens the full device editor for that member alone (design load, IP rating, ending…), with a
 * back button to the group; the selection stays the whole group.
 */
export function DeviceGroupSection() {
  const plan = useSession((s) => s.plan);
  const selection = useSession((s) => s.selection);
  const applyEdit = useSession((s) => s.applyEdit);
  const [error, setError] = useState<string | null>(null);
  /** The member whose own editor is open, and its group (a newly selected group starts closed). */
  const [editing, setEditing] = useState<{ groupId: string; deviceId: string } | null>(null);
  if (plan === null) return null;
  const group = selectedGroup(selection, plan);
  if (group === undefined) return null;
  if (editing !== null && editing.groupId === group.id && group.deviceIds.includes(editing.deviceId)) {
    return <DeviceSection deviceIds={[editing.deviceId]} onBack={() => setEditing(null)} />;
  }
  const unit = plan.preferences.lengthUnit;
  const members = groupMembers(plan, group);
  if (members.length === 0) return null;
  const horizontal = group.alignment === "horizontal";

  /** Apply `edit`, unless `refusal` (the group's own refusal, in the catalog's words) says why not. */
  const run = (edit: Edit, refusal: string | null = null) => setError(refusal ?? applyEdit(edit));
  const change = (
    member: WallDevice,
    changes: Extract<Edit, { type: "updateDevice" }>["changes"],
    updated: WallDevice,
  ) => run({ type: "updateDevice", deviceId: member.id, changes }, memberRefusal(plan, group, updated));

  return (
    <InspectorPanel
      aria-label={t("deviceGroup.section")}
      title={t("deviceGroup.section")}
      action={<Muted>{t("deviceGroup.count", { count: members.length })}</Muted>}
    >
      <InspectorChoice
        label={t("deviceGroup.alignment")}
        value={group.alignment}
        options={(["horizontal", "vertical"] as const).map((a) => ({
          value: a,
          label: t(`deviceGroup.alignment.${a}`),
        }))}
        onChange={(alignment) =>
          run(
            { type: "setDeviceGroupAlignment", groupId: group.id, alignment },
            alignmentRefusal(plan, group, alignment),
          )
        }
      />
      {horizontal && (
        <InspectorRow label={t("deviceGroup.height")} htmlFor="device-group-height">
          <LengthInput
            id="device-group-height"
            label={t("deviceGroup.height")}
            valueMm={members[0]!.heightMm}
            unit={unit}
            validate={(mm) => mm >= 0}
            onCommit={(heightMm) => change(members[0]!, { heightMm }, { ...members[0]!, heightMm })}
          />
        </InspectorRow>
      )}
      <ol aria-label={t("deviceGroup.members")} className="m-0 flex list-none flex-col gap-2 p-0">
        {members.map((m, i) => {
          const type = plan.catalog.deviceTypes.find((x) => x.id === m.type);
          const gangs = m.gangs ?? type?.gangs ?? 1;
          const name = t("deviceGroup.member", { n: i + 1 });
          const options = plan.catalog.deviceTypes.filter(
            (x) => isGroupableType(x) && x.mounts.includes(m.mount),
          );
          return (
            <li key={m.id} className="flex flex-col gap-1 rounded-md border p-2" aria-label={name}>
              <div className="flex items-center gap-2">
                {type !== undefined && <DeviceGlyph type={type} gangs={gangs} className="size-5 shrink-0" />}
                <NativeSelect
                  size="sm"
                  className="min-w-0 flex-1"
                  aria-label={t("deviceGroup.type", { name })}
                  value={m.type}
                  onChange={(e) =>
                    run(
                      { type: "setDeviceType", deviceId: m.id, deviceType: e.target.value },
                      memberRefusal(plan, group, withDeviceType(m, e.target.value)),
                    )
                  }
                >
                  {options.map((o) => (
                    <NativeSelectOption key={o.id} value={o.id}>
                      {o.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <Tip text={t("deviceGroup.editHint")}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("deviceGroup.edit", { name })}
                    onClick={() => {
                      setError(null);
                      setEditing({ groupId: group.id, deviceId: m.id });
                    }}
                  >
                    <HugeiconsIcon icon={PencilEdit01Icon} strokeWidth={2} />
                  </Button>
                </Tip>
                <Tip text={t("deviceGroup.deleteHint")}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("deviceGroup.delete", { name })}
                    onClick={() => run({ type: "deleteDevices", deviceIds: [m.id] })}
                  >
                    <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                  </Button>
                </Tip>
              </div>
              {isGangedKind(type?.kind) && (
                <InspectorRow label={t("device.gangs")} htmlFor={`group-gangs-${m.id}`}>
                  <NumberInput
                    id={`group-gangs-${m.id}`}
                    label={t("deviceGroup.gangs", { name })}
                    value={gangs}
                    inherited={m.gangs === undefined}
                    validate={(n) => n >= 1 && n <= 4}
                    onCommit={(n) => change(m, { overrides: { gangs: n } }, { ...m, gangs: n })}
                  />
                </InspectorRow>
              )}
              {!horizontal && (
                <InspectorRow label={t("device.height")} htmlFor={`group-height-${m.id}`}>
                  <LengthInput
                    id={`group-height-${m.id}`}
                    label={t("deviceGroup.memberHeight", { name })}
                    valueMm={m.heightMm}
                    unit={unit}
                    validate={(mm) => mm >= 0}
                    onCommit={(heightMm) => change(m, { heightMm }, { ...m, heightMm })}
                  />
                </InspectorRow>
              )}
            </li>
          );
        })}
      </ol>
      {error !== null && <InspectorError>{error}</InspectorError>}
      <Tip text={t("deviceGroup.ungroupHint")}>
        <Button
          variant="outline"
          size="sm"
          onClick={() => run({ type: "ungroupDevices", groupId: group.id })}
        >
          {t("deviceGroup.ungroup")}
        </Button>
      </Tip>
    </InspectorPanel>
  );
}
