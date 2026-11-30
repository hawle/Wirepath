import type { SnapResult } from "./snapping.ts";
import styles from "./SnapGuides.module.css";

/**
 * The overlay for a snap, drawn in plan mm inside a tool's overlay: the guide lines that explain
 * it (a face's extension, an alignment, an angle) and a mark on the point, square on an endpoint
 * and round otherwise. Nothing when the point is free. Every tool that snaps draws this.
 */
export function SnapGuides({ snap, scale }: { snap: SnapResult | null; scale: number }) {
  if (snap === null || snap.kind === null) return null;
  const size = 10 / scale;
  const { x, y } = snap.point;
  return (
    <g data-snap-overlay={snap.kind}>
      {snap.guides.map((g, i) => (
        <line
          key={i}
          className={styles.guide}
          data-snap-guide=""
          x1={g.a.x}
          y1={g.a.y}
          x2={g.b.x}
          y2={g.b.y}
        />
      ))}
      {snap.kind === "endpoint" || snap.kind === "areaCorner" ? (
        <rect
          className={styles.mark}
          data-snap={snap.kind}
          x={x - size / 2}
          y={y - size / 2}
          width={size}
          height={size}
        />
      ) : (
        <circle className={styles.mark} data-snap={snap.kind} cx={x} cy={y} r={size / 2} />
      )}
    </g>
  );
}
