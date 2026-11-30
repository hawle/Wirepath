import type { Point } from "../view/matrix.ts";
import type { OpeningShape, Segment } from "./openingShape.ts";
import styles from "./openings.module.css";

const line = (s: Segment, className: string | undefined, key?: string) => (
  <line key={key} className={className} x1={s[0].x} y1={s[0].y} x2={s[1].x} y2={s[1].y} />
);
const points = (ring: readonly Point[]) => ring.map((p) => `${p.x},${p.y}`).join(" ");

export type OpeningTone = "normal" | "selected" | "draft" | "refused" | "warning";

/**
 * One Opening drawn from its shape: the cut through the Wall (paper over the band and the face
 * lines), the jambs, a door's leaf and quarter arc, a window's glass line and lighter dashed arc.
 */
export function OpeningGlyph({
  shape,
  window,
  tone = "normal",
  id,
}: {
  shape: OpeningShape;
  /** A window, drawn with a glass line and a lighter dashed arc. */
  window: boolean;
  tone?: OpeningTone;
  id?: string;
}) {
  const { cut, gap, jambs, glass, leaf, arc } = shape;
  return (
    <g className={`${styles.opening} ${styles[tone]}`} data-opening={id} data-tone={tone}>
      {cut === null ? line(gap, styles.gap) : <polygon className={styles.cut} points={points(cut)} />}
      {jambs.map((j, i) => line(j, styles.line, `j${i}`))}
      {glass !== null && line(glass, styles.line)}
      {leaf !== null && line(leaf, styles.line)}
      {arc !== null && (
        <path
          className={window ? styles.windowArc : styles.arc}
          d={`M${arc.from.x},${arc.from.y} A${arc.radius},${arc.radius} 0 0 ${arc.sweep} ${arc.to.x},${arc.to.y}`}
        />
      )}
    </g>
  );
}
