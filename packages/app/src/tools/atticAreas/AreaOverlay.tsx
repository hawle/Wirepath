import type { AtticArea } from "@wirepath/engine";
import type { ComponentType } from "react";
import { useStore } from "zustand";
import { OUTLINE_CLASS, pointsOf } from "../../attic/AtticAreaLayer.tsx";
import styles from "../../attic/areas.module.css";
import { Label } from "../../canvas/marks.tsx";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { areaDraft } from "./draft.ts";

/**
 * What an Attic area tool draws over the plan: the polygon so far with the segment to the cursor
 * (dashed, in the kind's colour), its corners, the first one marked when a click there would close
 * it, the rectangle being dragged with its size, and the snap.
 */
export function makeAreaOverlay(kind: AtticArea["kind"]): ComponentType<{ scale: number }> {
  return function AreaOverlay({ scale }) {
    const { corners, next, rectangle } = useStore(areaDraft);
    const unit = useSession((s) => s.plan?.preferences.lengthUnit ?? "mm");
    const handle = 6 / scale;
    const outline = `${styles.draft} ${OUTLINE_CLASS[kind]}`;

    const through = rectangle ?? (next === null ? corners : [...corners, next.point]);
    const closing =
      corners.length >= 3 &&
      next !== null &&
      next.point.x === corners[0]!.x &&
      next.point.y === corners[0]!.y;
    const width = rectangle === null ? 0 : Math.abs(rectangle[1]!.x - rectangle[0]!.x);
    const height = rectangle === null ? 0 : Math.abs(rectangle[2]!.y - rectangle[1]!.y);

    return (
      <g className={styles.layer} data-tool-overlay={kind}>
        {rectangle !== null ? (
          <polygon className={outline} points={pointsOf(rectangle)} />
        ) : (
          through.length >= 2 && <polyline className={outline} points={pointsOf(through)} />
        )}
        {corners.map((p, i) => (
          <rect
            key={i}
            className={[styles.handle, i === 0 && closing ? styles.closing : ""].join(" ")}
            data-draft-corner={i}
            x={p.x - handle / 2}
            y={p.y - handle / 2}
            width={handle}
            height={handle}
          />
        ))}
        <SnapGuides snap={next} scale={scale} />
        {rectangle !== null && width > 0 && height > 0 && (
          <Label
            at={{
              x: (rectangle[0]!.x + rectangle[2]!.x) / 2,
              y: Math.min(rectangle[0]!.y, rectangle[2]!.y) - 14 / scale,
            }}
            text={`${formatLength(width, unit)} × ${formatLength(height, unit)}`}
            scale={scale}
            tone="draft"
          />
        )}
      </g>
    );
  };
}
