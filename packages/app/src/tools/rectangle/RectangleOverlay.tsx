import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { Label } from "../../canvas/marks.tsx";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { rectangleOf } from "./rectangle.ts";
import { useRectangleDraft } from "./rectangleState.ts";
import styles from "./RectangleOverlay.module.css";

/**
 * What the Rectangle room tool draws over the plan: the snap mark and guides, the first corner,
 * and the width and height of the rectangle (a typed side in amber). The faces themselves are in
 * the previewed Plan the canvas draws.
 */
export function RectangleOverlay({ scale }: { scale: number }) {
  const draft = useRectangleDraft((s) => s);
  const unit = useSession((s) => s.plan?.preferences.lengthUnit ?? "mm");
  const { start, snap } = draft;
  if (snap === null) return null;
  if (start === null) return <SnapGuides snap={snap} scale={scale} />;
  const { rect } = rectangleOf(draft, snap.point, unit);
  const corner = 6 / scale;
  return (
    <g className={styles.overlay} data-tool-overlay="rectangle">
      <rect
        className={styles.corner}
        x={start.x - corner / 2}
        y={start.y - corner / 2}
        width={corner}
        height={corner}
      />
      <SnapGuides snap={snap} scale={scale} />
      {rect !== null && (
        <>
          <Label
            at={{ x: (rect.x0 + rect.x1) / 2, y: rect.y0 - 14 / scale }}
            text={formatLength(rect.x1 - rect.x0, unit)}
            scale={scale}
            tone={draft.width !== "" ? "warn" : "draft"}
          />
          <Label
            at={{ x: rect.x1 + 30 / scale, y: (rect.y0 + rect.y1) / 2 }}
            text={formatLength(rect.y1 - rect.y0, unit)}
            scale={scale}
            tone={draft.height !== "" ? "warn" : "draft"}
          />
        </>
      )}
    </g>
  );
}
