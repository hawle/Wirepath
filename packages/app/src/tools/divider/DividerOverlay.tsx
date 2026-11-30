import { Label } from "../../canvas/marks.tsx";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import styles from "./DividerOverlay.module.css";
import { useDividerDraft } from "./draft.ts";

/**
 * What the Room divider tool draws over the plan: the divider so far and the segment to the next
 * corner, dashed in the accent colour, its corners, the snap guides and the segment's length.
 */
export function DividerOverlay({ scale }: { scale: number }) {
  const corners = useDividerDraft((s) => s.corners);
  const next = useDividerDraft((s) => s.next);
  const unit = useSession((s) => s.plan?.preferences.lengthUnit ?? "mm");
  const last = corners[corners.length - 1];
  const line = next === null || last === undefined ? corners : [...corners, next.point];
  const length =
    last === undefined || next === null ? 0 : Math.hypot(next.point.x - last.x, next.point.y - last.y);
  const size = 6 / scale;

  return (
    <g className={styles.overlay} data-tool-overlay="divider">
      {line.length > 1 && (
        <polyline className={styles.draft} points={line.map((q) => `${q.x},${q.y}`).join(" ")} />
      )}
      {corners.map((q, i) => (
        <rect
          key={i}
          className={styles.corner}
          x={q.x - size / 2}
          y={q.y - size / 2}
          width={size}
          height={size}
        />
      ))}
      <SnapGuides snap={next} scale={scale} />
      {length > 0 && next !== null && (
        <Label
          at={{ x: next.point.x + 40 / scale, y: next.point.y + 18 / scale }}
          text={formatLength(length, unit)}
          scale={scale}
          tone="draft"
        />
      )}
    </g>
  );
}
