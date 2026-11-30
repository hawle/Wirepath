import { useId } from "react";
import type { Point } from "../view/matrix.ts";
import type { ImageInfo } from "./imageFile.ts";
import styles from "./underlay.module.css";

const LOUPE_RADIUS = 64;
const LOUPE_ZOOM = 4;
/** Where the loupe sits relative to the pointer, in screen pixels. */
const LOUPE_OFFSET = 96;

interface Props {
  /** The pointer on the canvas (screen pixels) and the image pixel under it. */
  cursor: { screen: Point; px: Point };
  /** The plan point under the pointer. */
  at: Point;
  info: ImageInfo;
  /** Screen pixels per image pixel. */
  pxScale: number;
  viewScale: number;
  viewport: { width: number; height: number } | null;
}

/** The magnifier the Calibrate and Alignment point picks show: the image pixels under the pointer, enlarged. */
export function Loupe({ cursor, at, info, pxScale, viewScale, viewport }: Props) {
  const clip = useId().replace(/:/g, "");
  const loupe = loupeAt(cursor, viewport);
  return (
    <g
      className={styles.loupe}
      data-loupe=""
      transform={`translate(${at.x} ${at.y}) scale(${1 / viewScale})`}
    >
      <clipPath id={clip}>
        <circle cx={loupe.x} cy={loupe.y} r={LOUPE_RADIUS} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect
          className={styles.loupeBack}
          x={loupe.x - LOUPE_RADIUS}
          y={loupe.y - LOUPE_RADIUS}
          width={2 * LOUPE_RADIUS}
          height={2 * LOUPE_RADIUS}
        />
        <image
          href={info.url}
          width={info.width}
          height={info.height}
          transform={`translate(${loupe.x - cursor.px.x * pxScale * LOUPE_ZOOM} ${loupe.y - cursor.px.y * pxScale * LOUPE_ZOOM}) scale(${pxScale * LOUPE_ZOOM})`}
        />
      </g>
      <circle className={styles.loupeRing} cx={loupe.x} cy={loupe.y} r={LOUPE_RADIUS} />
      <line className={styles.loupeCross} x1={loupe.x - 12} y1={loupe.y} x2={loupe.x + 12} y2={loupe.y} />
      <line className={styles.loupeCross} x1={loupe.x} y1={loupe.y - 12} x2={loupe.x} y2={loupe.y + 12} />
    </g>
  );
}

/** The loupe's centre relative to the pointer, in screen pixels: up and right, flipped near the canvas edges. */
function loupeAt(cursor: { screen: Point }, viewport: { width: number; height: number } | null): Point {
  const room = LOUPE_OFFSET + LOUPE_RADIUS;
  const left = viewport !== null && cursor.screen.x > viewport.width - room;
  const below = cursor.screen.y < room;
  return { x: left ? -LOUPE_OFFSET : LOUPE_OFFSET, y: below ? LOUPE_OFFSET : -LOUPE_OFFSET };
}
