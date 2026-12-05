import type { Plan } from "@wirepath/engine";
import { useMemo } from "react";
import { Label } from "../canvas/marks.tsx";
import { PICK_FADE } from "../routing/routePick.ts";
import { useSupplyPath } from "../routing/useSupplyPath.ts";
import { useSession } from "../session/store.ts";
import { formatLength } from "../units/length.ts";
import styles from "./devices.module.css";
import { devicePose, devicesOnLevel } from "./geometry.ts";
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
 * The devices of a Level, from the Plan; the selected ones in the accent colour, and a lone selected
 * wall device with its height above the floor (with several selected, the inspector shows the
 * height: labels of devices side by side would run together). Floor mode only (attic devices are
 * not placed yet).
 */
export function DevicesLayer({ plan, levelId, scale }: { plan: Plan; levelId: string; scale: number }) {
  const selection = useSession((s) => s.selection);
  const devices = useMemo(() => devicesOnLevel(plan, levelId), [plan, levelId]);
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
  return (
    <g data-devices="">
      {devices.map((device) => {
        const type = plan.catalog.deviceTypes.find((d) => d.id === device.type);
        const pose = devicePose(plan, device);
        if (type === undefined || pose === null) return null;
        const isSelected = selected.has(device.id);
        return (
          <g
            key={device.id}
            opacity={onPath !== null && !onPath.has(device.id) ? PICK_FADE : undefined}
            data-faded={onPath !== null && !onPath.has(device.id) ? "" : undefined}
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
    </g>
  );
}

/** Where a selected wall device's height label goes: out from its face, past the symbol. */
function labelAbove({ at, angleDeg }: { at: { x: number; y: number }; angleDeg: number }, scale: number) {
  const radians = (angleDeg * Math.PI) / 180;
  const reach = 30 / scale;
  return { x: at.x + Math.sin(radians) * reach, y: at.y - Math.cos(radians) * reach };
}
