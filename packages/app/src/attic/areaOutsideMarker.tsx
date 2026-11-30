import type { WarningUi } from "../warnings/types.ts";
import { centroid } from "./areaGeometry.ts";
import { pointsOf } from "./AtticAreaLayer.tsx";
import styles from "./areas.module.css";

/**
 * The marker of an Attic area that reaches outside the building: a dashed amber outline over the
 * area with a badge at its centre. The Warning lists the area.
 */
export const areaOutsideMarker: NonNullable<WarningUi["marker"]> = (entry, { plan, scale }) => {
  const area = plan.atticAreas.find((a) => a.id === entry.warning.objectIds[0]);
  if (area === undefined) return null;
  const at = centroid(area.polygon);
  return (
    <g data-warning-area={area.id}>
      <polygon className={styles.warned} points={pointsOf(area.polygon)} />
      <circle className={styles.badge} cx={at.x} cy={at.y + 16 / scale} r={7 / scale} />
      <text className={styles.badgeText} x={at.x} y={at.y + 16 / scale} fontSize={10 / scale}>
        !
      </text>
    </g>
  );
};
