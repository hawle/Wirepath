import type { Point } from "../view/matrix.ts";
import { Label } from "./marks.tsx";
import type { SnapGuide, SnapResult } from "./snapping.ts";
import styles from "./SnapGuides.module.css";

/** How far in from a guide's start its label sits, in pixels. */
const LABEL_INSET_PX = 13;
/** Two labels nearer than this, in pixels on both axes, would overlap: the later one is left out. */
const LABEL_GAP_PX = 17;

/** Where a guide's label goes: on the line, a little in from its start `a`. */
function labelAt({ a, b }: SnapGuide, scale: number): Point {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) return a;
  const inset = Math.min(LABEL_INSET_PX / scale, length / 2);
  return { x: a.x + ((b.x - a.x) / length) * inset, y: a.y + ((b.y - a.y) / length) * inset };
}

/**
 * The labels to draw, the snapped guides' first: a hint whose label would overlap one already
 * placed (two guides close together in a small room) goes without.
 */
function placeLabels(snapped: readonly SnapGuide[], hints: readonly SnapGuide[], scale: number) {
  const placed: { at: Point; text: string; hint: boolean }[] = [];
  const clear = (at: Point) =>
    placed.every(
      (p) =>
        Math.abs(p.at.x - at.x) * scale >= LABEL_GAP_PX || Math.abs(p.at.y - at.y) * scale >= LABEL_GAP_PX,
    );
  for (const [guides, hint] of [
    [snapped, false],
    [hints, true],
  ] as const) {
    for (const g of guides) {
      if (g.label === undefined) continue;
      const at = labelAt(g, scale);
      if (hint && !clear(at)) continue;
      placed.push({ at, text: g.label, hint });
    }
  }
  return placed;
}

/**
 * The overlay for a snap, drawn in plan mm inside a tool's overlay: the guide lines that explain
 * it (a face's extension, an alignment, an angle, a room guide) and a mark on the point, square on
 * an endpoint and round otherwise; under them, faintly, the hints (a room's other guides), which
 * show also while the point is free. Nothing when the point is free and there are no hints. Every
 * tool that snaps draws this.
 */
export function SnapGuides({ snap, scale }: { snap: SnapResult | null; scale: number }) {
  if (snap === null) return null;
  const hints = snap.hints ?? [];
  if (snap.kind === null && hints.length === 0) return null;
  const size = 10 / scale;
  const { x, y } = snap.point;
  const labels = placeLabels(snap.kind === null ? [] : snap.guides, hints, scale);
  return (
    <>
      {hints.length > 0 && (
        <g data-room-guides="">
          {hints.map((g, i) => (
            <line
              key={i}
              className={styles.hint}
              data-snap-hint={g.label ?? ""}
              x1={g.a.x}
              y1={g.a.y}
              x2={g.b.x}
              y2={g.b.y}
            />
          ))}
          {labels
            .filter((l) => l.hint)
            .map((l, i) => (
              <text key={i} className={styles.hintLabel} x={l.at.x} y={l.at.y} fontSize={11 / scale}>
                {l.text}
              </text>
            ))}
        </g>
      )}
      {snap.kind !== null && (
        <g data-snap-overlay={snap.kind}>
          {snap.guides.map((g, i) => (
            <line
              key={i}
              className={styles.guide}
              data-snap-guide={g.label ?? ""}
              x1={g.a.x}
              y1={g.a.y}
              x2={g.b.x}
              y2={g.b.y}
            />
          ))}
          {labels
            .filter((l) => !l.hint)
            .map((l, i) => (
              <Label key={i} at={l.at} text={l.text} scale={scale} tone="draft" />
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
      )}
    </>
  );
}
