import type { Plan } from "@wirepath/engine";
import { useMemo } from "react";
import { useStore } from "zustand";
import { Label, LABEL_HEIGHT_PX, labelWidthPx } from "../canvas/marks.tsx";
import { PICK_FADE } from "../routing/routePick.ts";
import { useSupplyPath } from "../routing/useSupplyPath.ts";
import { useSession } from "../session/store.ts";
import { deviceDraft } from "../tools/device/state.ts";
import { formatLength } from "../units/length.ts";
import styles from "./devices.module.css";
import { devicePose, devicesOnLevel } from "./geometry.ts";
import { drawingPoint, groupDrawing, groupsOnLevel, labelBeyond, type GroupDrawing } from "./groupDrawing.ts";
import { DeviceSymbol } from "./symbols.tsx";

type DeviceType = Plan["catalog"]["deviceTypes"][number];

export type DeviceTone = "normal" | "selected" | "draft" | "refused";

/**
 * One device symbol at a pose in the plan: at `at`, turned by `angleDeg`, and drawn in pixels
 * whatever the zoom (`scale` is pixels per mm).
 */
export function DeviceGlyph({
  type,
  gangs,
  at,
  angleDeg,
  scale,
  tone = "normal",
  id,
}: {
  type: DeviceType;
  gangs?: number;
  at: { x: number; y: number };
  angleDeg: number;
  scale: number;
  tone?: DeviceTone;
  id?: string;
}) {
  return (
    <g
      className={`${styles.device} ${tone === "normal" ? "" : styles[tone]}`}
      data-device={id}
      data-tone={tone}
      transform={`translate(${at.x} ${at.y}) rotate(${angleDeg}) scale(${1 / scale})`}
    >
      <DeviceSymbol type={type} gangs={gangs} />
    </g>
  );
}

/**
 * A Device group as the plan draws it (`groupDrawing`): one outline, one symbol with the count of
 * positions or one icon per member, and with `showHeights` the members' heights.
 */
export function GroupGlyph({
  drawing,
  scale,
  tone = "normal",
  unit,
  showHeights,
  id,
}: {
  drawing: GroupDrawing;
  scale: number;
  tone?: DeviceTone;
  unit: Plan["preferences"]["lengthUnit"];
  showHeights: boolean;
  id?: string;
}) {
  const { outline, count } = drawing;
  const badge = count === null ? null : drawingPoint(drawing, outline.x + outline.width, outline.y, scale);
  return (
    <g
      data-device-group={id ?? ""}
      data-tone={tone}
      className={`${styles.device} ${tone === "normal" ? "" : styles[tone]}`}
    >
      <g
        transform={`translate(${drawing.at.x} ${drawing.at.y}) rotate(${drawing.angleDeg}) scale(${1 / scale})`}
      >
        <rect className={styles.groupOutline} {...outline} rx={3} />
        {drawing.icons.map((icon) => (
          <g
            key={icon.deviceIds.join(" ")}
            data-group-icon={icon.deviceIds.join(" ")}
            transform={`translate(${icon.x} ${icon.y})`}
          >
            <DeviceSymbol type={icon.type} gangs={icon.gangs} />
          </g>
        ))}
      </g>
      {badge !== null && (
        <g transform={`translate(${badge.x} ${badge.y}) scale(${1 / scale})`}>
          <circle className={styles.badge} r={6.5} />
          <text className={styles.badgeText} data-group-count="">
            {count}
          </text>
        </g>
      )}
      {showHeights && <HeightsLabel drawing={drawing} scale={scale} unit={unit} />}
    </g>
  );
}

/** A group's heights on one label beyond its outline: "300 mm · 1050 mm", from the floor up. */
function HeightsLabel({
  drawing,
  scale,
  unit,
}: {
  drawing: GroupDrawing;
  scale: number;
  unit: Plan["preferences"]["lengthUnit"];
}) {
  const text = drawing.heightsMm.map((h) => formatLength(h, unit)).join(" · ");
  const at = labelBeyond(drawing, labelWidthPx(text), LABEL_HEIGHT_PX, scale);
  return <Label at={at} text={text} scale={scale} />;
}

/**
 * The devices of a Level, from the Plan; the selected ones in the accent colour, and a lone selected
 * wall device with its height above the floor (with several selected, the inspector shows the
 * height: labels of devices side by side would run together). A Device group is drawn as one
 * (`GroupGlyph`), with its heights when it is selected; while the Device tool's ghost would join a
 * group, the tool overlay draws that group instead. Floor mode only (attic devices are not placed yet).
 */
export function DevicesLayer({ plan, levelId, scale }: { plan: Plan; levelId: string; scale: number }) {
  const selection = useSession((s) => s.selection);
  const devices = useMemo(() => devicesOnLevel(plan, levelId), [plan, levelId]);
  const groups = useMemo(() => groupsOnLevel(plan, levelId), [plan, levelId]);
  const joining = useStore(deviceDraft, (s) => s.ghost?.group?.deviceIds);
  const selected = new Set(selection.filter((i) => i.kind === "device").map((i) => i.id));
  const unit = plan.preferences.lengthUnit;
  // Isolate → Supply path (#187): the devices off the path fade; the path's ends stay clear.
  const supply = useSupplyPath();
  const onPath = useMemo(
    () =>
      supply === null
        ? null
        : new Set(plan.cables.filter((c) => supply.cableIds.includes(c.id)).flatMap((c) => [c.from, c.to])),
    [plan, supply],
  );
  const grouped = new Set(groups.flatMap((g) => g.members.map((m) => m.id)));
  const hidden = new Set(joining ?? []);
  const faded = (ids: readonly string[]) => onPath !== null && !ids.some((id) => onPath.has(id));
  return (
    <g data-devices="">
      {devices.map((device) => {
        if (grouped.has(device.id) || hidden.has(device.id)) return null;
        const type = plan.catalog.deviceTypes.find((d) => d.id === device.type);
        const pose = devicePose(plan, device);
        if (type === undefined || pose === null) return null;
        const isSelected = selected.has(device.id);
        return (
          <g
            key={device.id}
            opacity={faded([device.id]) ? PICK_FADE : undefined}
            data-faded={faded([device.id]) ? "" : undefined}
          >
            <DeviceGlyph
              id={device.id}
              type={type}
              gangs={device.gangs}
              at={pose.at}
              angleDeg={pose.angleDeg}
              scale={scale}
              tone={isSelected ? "selected" : "normal"}
            />
            {isSelected && selected.size === 1 && device.mount !== "ceiling" && (
              <Label at={labelAbove(pose, scale)} text={formatLength(device.heightMm, unit)} scale={scale} />
            )}
          </g>
        );
      })}
      {groups.map(({ group, members }) => {
        if (members.some((m) => hidden.has(m.id))) return null;
        const drawing = groupDrawing(plan, members, group.arrangement);
        if (drawing === null) return null;
        const ids = members.map((m) => m.id);
        const isSelected = ids.some((id) => selected.has(id));
        return (
          <g
            key={group.id}
            opacity={faded(ids) ? PICK_FADE : undefined}
            data-faded={faded(ids) ? "" : undefined}
          >
            <GroupGlyph
              id={group.id}
              drawing={drawing}
              scale={scale}
              tone={isSelected ? "selected" : "normal"}
              unit={unit}
              showHeights={isSelected}
            />
          </g>
        );
      })}
    </g>
  );
}

/** Where a selected wall device's height label goes: out from its face, past the symbol. */
function labelAbove({ at, angleDeg }: { at: { x: number; y: number }; angleDeg: number }, scale: number) {
  const radians = (angleDeg * Math.PI) / 180;
  const reach = 30 / scale;
  return { x: at.x + Math.sin(radians) * reach, y: at.y - Math.cos(radians) * reach };
}
