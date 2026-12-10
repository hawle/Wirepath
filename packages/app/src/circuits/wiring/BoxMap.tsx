import type { Plan } from "@wirepath/engine";
import { cn } from "@/lib/utils";
import { labelPoint } from "../../canvas/geometry.ts";
import { devicePosition } from "../../devices/geometry.ts";
import { t } from "../../messages/t.ts";

/**
 * The docked inspector's locator map: the Level's rooms outlined, the focused room darker and
 * named, the selected box and the devices it joins marked. Read-only.
 */
export function BoxMap({
  plan,
  spaceId,
  boxId,
  deviceIds,
}: {
  plan: Plan;
  spaceId: string;
  boxId?: string;
  deviceIds: readonly string[];
}) {
  const focus = plan.spaces.find((s) => s.id === spaceId);
  const levelId = focus?.levelId;
  const rooms = plan.spaces.flatMap((s) => (s.levelId === levelId && s.kind === "room" ? [s] : []));
  const pts = rooms.flatMap((r) => r.polygon.outline);
  if (pts.length === 0) return null;
  const pad = 300;
  const x0 = Math.min(...pts.map((p) => p.x)) - pad;
  const y0 = Math.min(...pts.map((p) => p.y)) - pad;
  const w = Math.max(...pts.map((p) => p.x)) + pad - x0;
  const h = Math.max(...pts.map((p) => p.y)) + pad - y0;
  const u = w / 288; // one pixel at the inspector's width, in mm
  const box = boxId === undefined ? undefined : plan.boxes.find((b) => b.id === boxId);
  const dots = deviceIds.flatMap((id) => {
    const d = plan.devices.find((x) => x.id === id);
    const at = d === undefined ? null : devicePosition(plan, d);
    return at === null ? [] : [{ id, at }];
  });
  return (
    <svg
      className="block h-auto w-full"
      viewBox={`${x0} ${y0} ${w} ${h}`}
      role="img"
      aria-label={t("diagram.map")}
    >
      {rooms.map((r) => (
        <path
          key={r.id}
          className={cn(
            "[vector-effect:non-scaling-stroke] fill-muted/50 stroke-foreground/15 [stroke-width:1] dark:fill-muted/25",
            r.id === spaceId && "fill-muted stroke-foreground [stroke-width:2] dark:fill-muted/70",
          )}
          d={`M${r.polygon.outline.map((p) => `${p.x} ${p.y}`).join("L")}Z`}
        />
      ))}
      {rooms.map((r) => {
        const p = labelPoint(r.polygon);
        const on = r.id === spaceId;
        const xs = r.polygon.outline.map((q) => q.x);
        const width = Math.max(...xs) - Math.min(...xs);
        const size = Math.min(u * (on ? 11 : 8.5), (width * 0.9) / (r.name.length * 0.56));
        return (
          <text
            key={r.id}
            className={cn(
              "pointer-events-none [dominant-baseline:middle] [text-anchor:middle]",
              on ? "fill-foreground font-semibold" : "fill-muted-foreground",
            )}
            x={p.x}
            y={p.y}
            fontSize={size}
          >
            {r.name}
          </text>
        );
      })}
      {dots.map(({ id, at }) => (
        <circle
          key={id}
          cx={at.x}
          cy={at.y}
          r={u * 3}
          className="fill-foreground stroke-background [stroke-width:1.5] [vector-effect:non-scaling-stroke]"
        />
      ))}
      {box !== undefined && (
        <rect
          x={box.position.x - u * 7}
          y={box.position.y - u * 7}
          width={u * 14}
          height={u * 14}
          className="fill-background stroke-foreground [stroke-width:2.5] [vector-effect:non-scaling-stroke]"
        />
      )}
    </svg>
  );
}
