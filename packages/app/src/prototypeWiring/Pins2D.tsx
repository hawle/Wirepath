// PROTOTYPE (throwaway, #163): drag and pin on the 2D plan. Mounted above the boxes. Handles,
// Waypoint diamonds, the rubber band while dragging, and box drag, per the ?drag= variant.
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { sessionStore } from "../session/store.ts";
import type { Point } from "../view/matrix.ts";
import { draggableRun, endDrag, midOf, moveDrag, startBoxDrag, startRunDrag, startWaypointDrag, takeRepick, waypointSpots } from "./drag.ts";
import { usePins } from "./pins.ts";
import { circuitColour, type RouteResult } from "./routes.ts";
import { routesStore, useRoutes, useRoutesUi } from "./routesStore.ts";
import type { Topology } from "./topology.ts";
import { useTopology } from "./wiringStore.ts";

/** Client point → plan mm, through the plan group's transform. */
export function clientToPlan(g: SVGGraphicsElement, x: number, y: number): Point {
  const m = g.getScreenCTM();
  if (m === null) return { x: 0, y: 0 };
  const p = new DOMPoint(x, y).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

/** Follow the pointer until release, after a press that started a drag. */
export function follow(toPlan: (e: PointerEvent) => Point | null) {
  const move = (e: PointerEvent) => {
    const p = toPlan(e);
    if (p !== null) moveDrag(p);
  };
  const up = () => {
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    endDrag();
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
}

/** Which handles the variant shows right now. */
export function useHandles(r: RouteResult | null) {
  const variant = usePins((s) => s.variant);
  const editMode = usePins((s) => s.editMode);
  const picked = useRoutesUi((s) => s.picked);
  const cable = useRoutesUi((s) => s.cable);
  const hidden = useRoutesUi((s) => s.hidden);
  const on = useRoutesUi((s) => s.routesOn);
  if (r === null || !on) return { runs: [], pinsLive: false, boxesLive: () => false };
  const shown = (id: string) => !hidden.includes(r.cables.find((c) => c.id === id)?.circuitId ?? "");
  // One cable picked in the Inspector: handles on that cable's runs only.
  const forCable = (id: string) =>
    r.stretches.filter((st) => st.cableIds.includes(id) && draggableRun(st)).map((st) => ({ st, at: midOf(st), ids: [id] }));
  let runs: { st: (typeof r.stretches)[number]; at: ReturnType<typeof midOf>; ids: string[] }[] = [];
  if (variant === "A") {
    if (cable !== null) runs = forCable(cable);
    else {
      const st = r.stretches.find((s) => s.key === picked);
      if (st !== undefined && draggableRun(st)) runs = [{ st, at: midOf(st), ids: st.cableIds.filter(shown) }];
    }
  } else if (variant === "C" && editMode) {
    runs =
      cable !== null
        ? forCable(cable)
        : r.stretches.filter((st) => draggableRun(st) && Math.hypot(st.a.x - st.b.x, st.a.y - st.b.y) >= 1000 && st.cableIds.some(shown)).map((st) => ({ st, at: midOf(st), ids: st.cableIds.filter(shown) }));
  }
  const pinsLive = variant !== "C" || editMode;
  const boxesLive = (id: string) => (variant === "A" ? picked === id : variant === "B" ? true : editMode);
  return { runs, pinsLive, boxesLive };
}

export function PinLayer2D({ scale }: { scale: number }) {
  const r = useRoutes();
  const t = useTopology();
  const drag = usePins((s) => s.drag);
  const selectedPin = usePins((s) => s.selectedPin);
  const hidden = useRoutesUi((s) => s.hidden);
  const on = useRoutesUi((s) => s.routesOn);
  const ref = useRef<SVGGElement>(null);
  const { runs, pinsLive, boxesLive } = useHandles(r);
  if (r === null || t === null || !on) return <g ref={ref} />;
  const px = (n: number) => n / scale;
  const toPlan = (e: { clientX: number; clientY: number }) => (ref.current === null ? null : clientToPlan(ref.current, e.clientX, e.clientY));
  const press = (start: () => void) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    sessionStore.getState().clearSelection();
    start();
    follow(toPlan);
  };
  const spots = waypointSpots(r, (c) => !hidden.includes(c.circuitId));
  const sel = selectedPin;
  return (
    <g ref={ref} data-pins-layer="">
      {/* Waypoint diamonds: always shown; a pin you can see. */}
      {spots.map((s) => {
        const isSel = sel !== null && sel.x === s.at.x && sel.y === s.at.y && sel.z === s.at.z;
        const hit = r.keepOutHits.some((h) => s.cables.some((c, i) => c.key === h.key && s.indices[i] === h.index));
        const d = px(isSel ? 7 : 5.5);
        return (
          <g key={`${s.at.x},${s.at.y},${s.at.z}`} transform={`translate(${s.at.x} ${s.at.y}) rotate(45)`}>
            <rect
              x={-d}
              y={-d}
              width={2 * d}
              height={2 * d}
              fill="var(--background)"
              stroke={hit ? "#e5484d" : circuitColour(t, s.cables[0]!.circuitId)}
              strokeWidth={px(isSel ? 2.5 : 1.8)}
              className={cn(pinsLive ? "cursor-grab" : "pointer-events-none")}
              onPointerDown={press(() => {
                startWaypointDrag(r, t, s.at, null);
                routesStore.getState().set({ picked: null });
              })}
            />
            {s.cables.length > 1 && <circle r={px(1.6)} fill={circuitColour(t, s.cables[0]!.circuitId)} className="pointer-events-none" />}
          </g>
        );
      })}
      {/* Run handles. */}
      {drag === null &&
        runs.map(({ st, at, ids }) => (
          <g key={`h-${st.key}`} transform={`translate(${at.x} ${at.y})`} className="cursor-grab" onPointerDown={press(() => startRunDrag(r, t, ids, at, st.a.z))}>
            <circle r={px(8)} className="fill-background stroke-foreground [stroke-width:1.5] [vector-effect:non-scaling-stroke]" />
            <path d={`M${-px(4)} 0H${px(4)}M0 ${-px(4)}V${px(4)}`} className="stroke-foreground [stroke-width:1.5] [vector-effect:non-scaling-stroke]" />
          </g>
        ))}
      {/* Boxes: pinned ones show a pin dot; live ones take a drag. */}
      {r.boxes.map((b) => (
        <g key={b.id}>
          {b.pinned && <circle cx={b.at.x + px(8)} cy={b.at.y - px(8)} r={px(3)} className="pointer-events-none fill-foreground" />}
          {boxesLive(b.id) && (
            <rect
              x={b.at.x - px(9)}
              y={b.at.y - px(9)}
              width={px(18)}
              height={px(18)}
              className="cursor-move fill-transparent"
              onPointerDown={press(() => {
                routesStore.getState().set({ picked: b.id, cable: null });
                startBoxDrag(r, b.id);
              })}
            />
          )}
        </g>
      ))}
      {drag !== null && <DragBand2D t={t} r={r} px={px} />}
    </g>
  );
}

function DragBand2D({ t, r, px }: { t: Topology; r: RouteResult; px: (n: number) => number }) {
  const drag = usePins((s) => s.drag)!;
  const at = drag.at;
  const inKeepOut = r.areas.some((a) => a.kind === "keep-out" && at.x >= a.ring[0]!.x && at.x <= a.ring[2]!.x && at.y >= a.ring[0]!.y && at.y <= a.ring[2]!.y);
  void t;
  if (drag.kind === "box") {
    return (
      <g className="pointer-events-none">
        <rect x={at.x - px(7)} y={at.y - px(7)} width={px(14)} height={px(14)} className="fill-amber-400/70 stroke-foreground [stroke-width:1.5] [vector-effect:non-scaling-stroke]" />
        <Label x={at.x} y={at.y} px={px} text="Release to pin the box here" />
      </g>
    );
  }
  return (
    <g className="pointer-events-none">
      {drag.bands.map((b, i) => (
        <path
          key={i}
          d={`M${b.from.x} ${b.from.y}H${at.x}V${at.y}M${at.x} ${at.y}H${b.to.x}V${b.to.y}`}
          fill="none"
          stroke={b.colour}
          strokeWidth={px(2)}
          strokeDasharray={`${px(6)} ${px(4)}`}
          opacity={drag.willRemove ? 0.35 : 0.9}
        />
      ))}
      <g transform={`translate(${at.x} ${at.y}) rotate(45)`}>
        <rect x={-px(7)} y={-px(7)} width={px(14)} height={px(14)} fill="var(--background)" stroke={inKeepOut ? "#e5484d" : "var(--foreground)"} strokeWidth={px(2.5)} opacity={drag.willRemove ? 0.4 : 1} />
      </g>
      <Label
        x={at.x}
        y={at.y}
        px={px}
        tone={inKeepOut && !drag.willRemove ? "warn" : "plain"}
        text={
          drag.willRemove
            ? "Release to remove the Waypoint"
            : inKeepOut
              ? "In a Keep-out area: Route through keep-out"
              : `${drag.keys.length} ${drag.keys.length === 1 ? "cable" : "cables"} · release to pin`
        }
      />
    </g>
  );
}

function Label({ x, y, px, text, tone = "plain" }: { x: number; y: number; px: (n: number) => number; text: string; tone?: "plain" | "warn" }) {
  return (
    <foreignObject x={x + px(12)} y={y + px(10)} width={px(320)} height={px(28)} className="overflow-visible">
      <div
        className={cn(
          "inline-block rounded-md border px-1.5 py-0.5 text-xs whitespace-nowrap shadow-sm",
          tone === "warn" ? "border-red-500/60 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200" : "bg-popover text-popover-foreground",
        )}
        style={{ fontSize: 12 }}
      >
        {text}
      </div>
    </foreignObject>
  );
}

/** After a drop, pick the run at the new Waypoint so the same cables stay listed. */
export function useRepick(r: RouteResult | null) {
  useEffect(() => {
    if (r === null) return;
    {
      const x = takeRepick();
      if (x === null) return;
      const ids = r.cables.filter((c) => x.keys.includes(c.key)).map((c) => c.id);
      const on = (st: (typeof r.stretches)[number]) => {
        if (st.a.z !== x.at.z || st.b.z !== x.at.z) return false;
        const minX = Math.min(st.a.x, st.b.x), maxX = Math.max(st.a.x, st.b.x), minY = Math.min(st.a.y, st.b.y), maxY = Math.max(st.a.y, st.b.y);
        return x.at.x >= minX && x.at.x <= maxX && x.at.y >= minY && x.at.y <= maxY;
      };
      const st = r.stretches.find((s) => on(s) && ids.every((id) => s.cableIds.includes(id)));
      const ui = routesStore.getState();
      ui.set({ picked: st?.key ?? null, cable: ui.cable !== null && ids.includes(ui.cable) ? ui.cable : null, inspOpen: true });
    }
  }, [r]);
}

