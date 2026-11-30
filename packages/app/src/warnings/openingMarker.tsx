import { OpeningGlyph } from "../canvas/OpeningGlyph.tsx";
import { openingShape } from "../canvas/openingShape.ts";
import type { WarningUi } from "./types.ts";
import styles from "./openingMarker.module.css";

/**
 * The marker of an Opening Warning (straddles two Walls, overlap, taller than the room): the
 * Opening drawn in the warning tone with an amber outline round its cut through the Wall, or
 * along its face on an unpaired stretch. Every Opening the Warning names gets one (an overlap
 * names both); the other objects it names (the Walls of a straddle) get none.
 */
export const openingMarker: NonNullable<WarningUi["marker"]> = (entry, { plan }) =>
  entry.warning.objectIds.flatMap((id) => {
    const opening = plan.openings.find((o) => o.id === id);
    const shape = opening === undefined ? null : openingShape(plan, opening);
    if (opening === undefined || shape === null) return [];
    const { cut, gap } = shape;
    return [
      <g key={id} data-warning-opening={id}>
        <OpeningGlyph shape={shape} window={opening.kind === "window"} tone="warning" />
        {cut === null ? (
          <line className={styles.outline} x1={gap[0].x} y1={gap[0].y} x2={gap[1].x} y2={gap[1].y} />
        ) : (
          <polygon className={styles.outline} points={cut.map((p) => `${p.x},${p.y}`).join(" ")} />
        )}
      </g>,
    ];
  });
