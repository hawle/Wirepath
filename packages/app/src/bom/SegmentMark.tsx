import { useRouting } from "../routing/routingStore.ts";
import { useBomUi } from "./bomUiStore.ts";
import { segmentNo } from "./segmentText.ts";

const MARK_PX = 12;
const LABEL_FONT_PX = 11;

/**
 * The Segment shown from the BOM (Show on plan), drawn on its Level's 2D plan in yellow under the
 * cables with its number beside it, while its run pick stands. A Segment with no length on the
 * plan (a Drop, a Device stub) is a dot.
 */
export function SegmentMark({ levelId, scale }: { levelId: string; scale: number }) {
  const shown = useBomUi((s) => s.shown);
  const picked = useRouting((s) => s.picked);
  if (shown === null || picked !== shown.pick || shown.segment.levelId !== levelId) return null;
  const { segment } = shown;
  const px = (n: number) => n / scale;
  const lines = segment.pieces.filter(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) > 1);
  const { a, b } = segment.longest;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const label = segmentNo(segment.number);
  const width = px(LABEL_FONT_PX * 0.62 * label.length + 8);
  return (
    <g data-segment-mark={segment.number} pointerEvents="none">
      {lines.map(([p, q], i) => (
        <line
          key={i}
          x1={p.x}
          y1={p.y}
          x2={q.x}
          y2={q.y}
          className="stroke-yellow-400/60"
          strokeWidth={px(MARK_PX)}
          strokeLinecap="round"
        />
      ))}
      {lines.length === 0 && (
        <circle cx={mid.x} cy={mid.y} r={px(MARK_PX * 0.75)} className="fill-yellow-400/60" />
      )}
      <g transform={`translate(${mid.x + px(10)} ${mid.y - px(9)})`}>
        <rect
          width={width}
          height={px(18)}
          rx={px(4)}
          className="fill-yellow-300 stroke-yellow-600"
          strokeWidth={px(1)}
        />
        <text
          x={width / 2}
          y={px(13)}
          textAnchor="middle"
          fontSize={px(LABEL_FONT_PX)}
          fontWeight={700}
          className="fill-neutral-900 font-mono"
        >
          {label}
        </text>
      </g>
    </g>
  );
}
