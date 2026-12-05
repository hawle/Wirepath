import type { Plan } from "@wirepath/engine";
import type { ReactNode } from "react";
import { devicePosition } from "../devices/geometry.ts";
import { t } from "../messages/t.ts";

type Device = Plan["devices"][number];

/*
 * The Circuit edit dialog's map: the Level's rooms with the devices of the Circuit's kind. A filled
 * dot is on this Circuit, a hollow one elsewhere; click one to add or remove it.
 *
 * `overlay` is drawn in plan millimetres above the rooms and below the dots: the Circuit's straight
 * box-to-box lines and its Room junction boxes (CircuitLines). As a function it gets the map's
 * unit (one "pixel" of the drawing, in mm) to size its strokes.
 */
export function CircuitMap({
  plan,
  levelId,
  devices,
  picked,
  onToggle,
  overlay,
}: {
  plan: Plan;
  levelId: string;
  /** The devices that can be on this Circuit. */
  devices: readonly Device[];
  picked: ReadonlySet<string>;
  onToggle: (deviceId: string) => void;
  overlay?: ReactNode | ((unit: number) => ReactNode);
}) {
  const spaces = plan.spaces.flatMap((s) => (s.levelId === levelId && s.kind === "room" ? [s] : []));
  const level = plan.levels.find((l) => l.id === levelId);
  const xs = spaces.flatMap((s) => s.polygon.outline.map((p) => p.x));
  const ys = spaces.flatMap((s) => s.polygon.outline.map((p) => p.y));
  if (xs.length === 0) return <p className="text-muted-foreground">{t("circuits.edit.noLevel")}</p>;
  const pad = 500;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) + pad - x0;
  const h = Math.max(...ys) + pad - y0;
  const unit = Math.max(w, h) / 90; // one "pixel" of the drawing, in mm
  const here = devices.flatMap((d) => {
    const at = devicePosition(plan, d);
    const space = plan.spaces.find((s) => s.id === d.spaceId);
    return at === null || space?.levelId !== levelId ? [] : [{ device: d, at }];
  });
  const kind =
    devices[0] === undefined
      ? ""
      : (plan.catalog.deviceTypes.find((x) => x.id === devices[0]!.type)?.name ?? "");
  return (
    <svg
      viewBox={`${x0} ${y0} ${w} ${h}`}
      role="group"
      aria-label={t("circuits.edit.map", { level: level?.name ?? "", kind: kind.toLowerCase() })}
      className="max-h-[420px] w-full flex-1 select-none text-foreground"
    >
      {spaces.map((space) => {
        const ring = space.polygon.outline;
        const cx = ring.reduce((n, p) => n + p.x, 0) / ring.length;
        const cy = ring.reduce((n, p) => n + p.y, 0) / ring.length;
        return (
          <g key={space.id}>
            <polygon
              points={ring.map((p) => `${p.x},${p.y}`).join(" ")}
              className="fill-background stroke-border"
              strokeWidth={unit * 1.5}
            />
            <text
              x={cx}
              y={cy}
              textAnchor="middle"
              className="fill-muted-foreground"
              style={{ fontSize: unit * 3.4 }}
            >
              {space.name}
            </text>
          </g>
        );
      })}
      {typeof overlay === "function" ? overlay(unit) : overlay}
      {here.map(({ device, at }) => {
        const on = picked.has(device.id);
        return (
          <circle
            key={device.id}
            cx={at.x}
            cy={at.y}
            r={unit * 2}
            role="checkbox"
            aria-checked={on}
            aria-label={`${plan.catalog.deviceTypes.find((x) => x.id === device.type)?.name ?? ""} ${
              plan.spaces.find((s) => s.id === device.spaceId)?.name ?? ""
            }`}
            tabIndex={0}
            className={
              on
                ? "cursor-pointer fill-foreground stroke-foreground"
                : "cursor-pointer fill-background stroke-muted-foreground"
            }
            strokeWidth={unit * 1.2}
            onClick={() => onToggle(device.id)}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                onToggle(device.id);
              }
            }}
          />
        );
      })}
    </svg>
  );
}
