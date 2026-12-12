import type { Plan } from "@wirepath/engine";
import type { Point } from "../view/matrix.ts";
import { pointOnFace } from "../warnings/locate.ts";
import styles from "./marks.module.css";

/** Small canvas marks shared by tools and Warning markers. All in plan mm. */

type WallFace = Plan["wallFaces"][number];

/** A `Label`'s pill on screen: its width for a text, and its height, in pixels. */
export const labelWidthPx = (text: string) => text.length * 6.2 + 8;
export const LABEL_HEIGHT_PX = 16;

/** A text label on a pill that keeps its size on screen. */
export function Label({
  at,
  text,
  scale,
  tone = "plain",
}: {
  at: Point;
  text: string;
  /** Pixels per millimetre. */
  scale: number;
  tone?: "plain" | "draft" | "warn";
}) {
  const width = labelWidthPx(text) / scale;
  const height = LABEL_HEIGHT_PX / scale;
  return (
    <g className={styles.label}>
      <rect
        className={styles.labelBg}
        x={at.x - width / 2}
        y={at.y - height / 2}
        width={width}
        height={height}
        rx={3 / scale}
      />
      <text className={`${styles.labelText} ${styles[tone]}`} x={at.x} y={at.y} fontSize={11 / scale}>
        {text}
      </text>
    </g>
  );
}

/** An unpaired stretch of a Wall face: a dashed amber line over the span. */
export function StretchLine({ face, span }: { face: WallFace; span: { fromMm: number; toMm: number } }) {
  const a = pointOnFace(face, span.fromMm);
  const b = pointOnFace(face, span.toMm);
  return <line className={styles.stretch} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
}

/** The point beside the middle of a stretch of a face, `offsetPx` to its left (seen from a to b). */
export function besideStretch(
  face: WallFace,
  span: { fromMm: number; toMm: number },
  offsetPx: number,
  scale: number,
): Point {
  const mid = pointOnFace(face, (span.fromMm + span.toMm) / 2);
  const length = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y) || 1;
  const nx = -(face.b.y - face.a.y) / length;
  const ny = (face.b.x - face.a.x) / length;
  return { x: mid.x + (nx * offsetPx) / scale, y: mid.y + (ny * offsetPx) / scale };
}
