import type { Plan, Segment } from "@wirepath/engine";
import { segmentNo } from "./segmentText.ts";

/** The two plans a Level prints: the attic runs, then the runs in the rooms (Drops, Wall zones, Device stubs). */
export type PlanLayer = "attic" | "rooms";

/** Which Segments each layer holds. */
export const inLayer = (s: Segment, layer: PlanLayer): boolean =>
  (s.kind === "attic" || s.kind === "crossing") === (layer === "attic");

const ROUTE: Record<PlanLayer, string> = { attic: "#2563eb", rooms: "#525252" };

/** The middle of a Segment's longest piece: where its number goes. */
function mid(s: Segment): { x: number; y: number } {
  const { a, b } = s.longest;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * One Level's plan for paper: its rooms in light grey and every Segment of the layer drawn along
 * its pieces with its number (`#12`) at the middle of its longest piece. A Segment with no length
 * on the plan (a Drop, a Device stub) is a dot with its number beside it. Always light, black ink.
 */
export function PrintPlan({
  plan,
  levelId,
  layer,
  segments,
}: {
  plan: Plan;
  levelId: string;
  layer: PlanLayer;
  segments: readonly Segment[];
}) {
  const rooms = plan.spaces.filter((s) => s.levelId === levelId && s.kind === "room");
  const mine = segments.filter((s) => s.levelId === levelId && inLayer(s, layer));
  const points = [
    ...rooms.flatMap((r) => (r.kind === "room" ? r.polygon.outline : [])),
    ...mine.flatMap((s) => s.pieces.flat()),
  ];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const pad = 800;
  const minX = Math.min(...xs, 0) - pad;
  const minY = Math.min(...ys, 0) - pad;
  const w = Math.max(...xs, 1) + pad - minX;
  const h = Math.max(...ys, 1) + pad - minY;
  const u = w / 1000;
  const flat = (s: Segment) => s.pieces.filter(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) > 1);
  const colour = ROUTE[layer];
  return (
    <svg viewBox={`${minX} ${minY} ${w} ${h}`} className="block h-full w-full" role="img">
      {rooms.map((r) => {
        if (r.kind !== "room") return null;
        const o = r.polygon.outline;
        return (
          <g key={r.id}>
            <polygon
              points={o.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="#f5f5f5"
              stroke="#a3a3a3"
              strokeWidth={u * 3}
            />
            <text
              x={o.reduce((sum, p) => sum + p.x, 0) / o.length}
              y={o.reduce((sum, p) => sum + p.y, 0) / o.length}
              textAnchor="middle"
              fontSize={u * 14}
              fill="#a3a3a3"
            >
              {r.name}
            </text>
          </g>
        );
      })}
      {mine.map((s) => {
        const lines = flat(s);
        return (
          <g key={s.number}>
            {lines.map(([a, b], i) => (
              <line
                key={i}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={colour}
                strokeWidth={u * (2 + Math.min(4, s.cableIds.length))}
                strokeLinecap="round"
              />
            ))}
            {lines.length === 0 && <circle cx={mid(s).x} cy={mid(s).y} r={u * 5} fill={colour} />}
          </g>
        );
      })}
      {mine.map((s) => {
        const text = segmentNo(s.number);
        const fs = u * 11;
        const width = fs * (0.62 * text.length + 0.6);
        const { x, y } = mid(s);
        const dx = flat(s).length === 0 ? fs * 1.2 : 0;
        return (
          <g key={s.number} data-segment-label={s.number}>
            <rect
              x={x + dx - width / 2}
              y={y - fs * 0.75}
              width={width}
              height={fs * 1.5}
              rx={fs * 0.3}
              fill="#fff"
              stroke="#737373"
              strokeWidth={u * 1.2}
            />
            <text
              x={x + dx}
              y={y + fs * 0.36}
              textAnchor="middle"
              fontSize={fs}
              fontWeight={600}
              fill="#111"
              fontFamily="ui-monospace, monospace"
            >
              {text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
