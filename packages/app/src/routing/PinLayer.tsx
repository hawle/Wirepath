import type { Plan } from "@wirepath/engine";
import { cn } from "@/lib/utils";
import { dragLabel, usePinDrag, type PinDrag } from "./pinDrag.ts";
import { handlesOnLevel, KEEP_OUT_RED, runHandles, waypointSpots } from "./pins.ts";
import { useRouting } from "./routingStore.ts";

/** Sizes on screen (px). */
const DIAMOND_PX = 5.5;
const DIAMOND_PICKED_PX = 7;
const HANDLE_PX = 8;

/**
 * Drag and pin on the plan (#190), over the devices: every ◆ Waypoint of the Level (in its
 * Circuit's colour, red in a Keep-out area, a dot when several cables are pinned there), the ⊕
 * handle of the picked run (or of the isolated cable's runs), and while dragging the dashed band
 * from the neighbouring pins to the pointer with its label. It takes no pointer: the Select tool
 * hit-tests the same places (`startPinDragAt`).
 */
export function PinLayer({ plan, levelId, scale }: { plan: Plan; levelId: string; scale: number }) {
  const on = useRouting((s) => s.routesOn);
  const hidden = useRouting((s) => s.hiddenCircuits);
  const picked = useRouting((s) => s.picked);
  const isolatedCable = useRouting((s) => s.isolatedCable);
  const drag = usePinDrag((s) => s.drag);
  if (!on) return null;
  const px = (n: number) => n / scale;
  const spots = waypointSpots(plan, hidden, levelId);
  const handles =
    drag === null ? handlesOnLevel(plan, runHandles(plan, picked, isolatedCable, hidden), levelId) : [];
  const pickedIds = picked?.kind === "waypoint" ? picked.ids : [];
  return (
    <g data-pin-layer="" className="pointer-events-none">
      {spots.map((s) => {
        const isPicked = s.waypointIds.some((id) => pickedIds.includes(id));
        const moving = drag?.kind === "waypoint" && s.waypointIds.some((id) => drag.waypointIds.includes(id));
        const d = px(isPicked ? DIAMOND_PICKED_PX : DIAMOND_PX);
        return (
          <g
            key={s.key}
            data-waypoint={s.waypointIds.join(" ")}
            data-picked={isPicked || undefined}
            data-keep-out={s.keepOut || undefined}
            transform={`translate(${s.at.x} ${s.at.y}) rotate(45)`}
            opacity={moving ? 0.35 : undefined}
          >
            <rect
              x={-d}
              y={-d}
              width={2 * d}
              height={2 * d}
              fill="var(--background)"
              stroke={s.color}
              strokeWidth={px(isPicked ? 2.5 : 1.8)}
            />
            {s.cableIds.length > 1 && <circle r={px(1.6)} fill={s.color} />}
          </g>
        );
      })}
      {handles.map((h) => (
        <g key={h.key} data-run-handle={h.cableIds.join(" ")} transform={`translate(${h.at.x} ${h.at.y})`}>
          <circle
            r={px(HANDLE_PX)}
            className="fill-background stroke-foreground [stroke-width:1.5] [vector-effect:non-scaling-stroke]"
          />
          <path
            d={`M${-px(4)} 0H${px(4)}M0 ${-px(4)}V${px(4)}`}
            className="stroke-foreground [stroke-width:1.5] [vector-effect:non-scaling-stroke]"
          />
        </g>
      ))}
      {drag !== null && <DragBand drag={drag} px={px} />}
    </g>
  );
}

function DragBand({ drag, px }: { drag: PinDrag; px: (n: number) => number }) {
  const { at } = drag;
  const label = dragLabel(drag);
  return (
    <g data-pin-band="">
      {drag.bands.map((b, i) => (
        <path
          key={i}
          d={`M${b.from.x} ${b.from.y}H${at.x}V${at.y}M${at.x} ${at.y}H${b.to.x}V${b.to.y}`}
          fill="none"
          stroke={b.color}
          strokeWidth={px(2)}
          strokeDasharray={`${px(6)} ${px(4)}`}
          opacity={drag.willRemove ? 0.35 : 0.9}
        />
      ))}
      <g transform={`translate(${at.x} ${at.y}) rotate(45)`}>
        <rect
          x={-px(7)}
          y={-px(7)}
          width={px(14)}
          height={px(14)}
          fill="var(--background)"
          stroke={drag.keepOut !== null ? KEEP_OUT_RED : "var(--foreground)"}
          strokeWidth={px(2.5)}
          opacity={drag.willRemove ? 0.4 : 1}
        />
      </g>
      {/* Screen pixels inside: the label keeps its size at any zoom. */}
      <g transform={`translate(${at.x} ${at.y}) scale(${px(1)})`}>
        <foreignObject x={12} y={10} width={320} height={28} className="overflow-visible">
          <div
            data-pin-label=""
            className={cn(
              "inline-block rounded-md border px-1.5 py-0.5 text-xs whitespace-nowrap shadow-sm",
              label.warn
                ? "border-red-500/60 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200"
                : "bg-popover text-popover-foreground",
            )}
            style={{ fontSize: 12 }}
          >
            {label.text}
          </div>
        </foreignObject>
      </g>
    </g>
  );
}
