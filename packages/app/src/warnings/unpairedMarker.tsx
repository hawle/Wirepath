import { StretchLine } from "../canvas/marks.tsx";
import { pointOnFace } from "./locate.ts";
import type { WarningUi } from "./types.ts";
import styles from "./unpairedMarker.module.css";

/**
 * The marker of an unpaired Wall face stretch: a dashed amber line over the stretch with a badge
 * at its middle. The Warning lists the Wall of one face, then the face.
 */
export const unpairedMarker: NonNullable<WarningUi["marker"]> = (entry, { plan, scale }) => {
  const wall = plan.walls.find((w) => w.id === entry.warning.objectIds[0]);
  const face = plan.wallFaces.find((f) => f.id === wall?.faceIds[0]);
  if (wall === undefined || face === undefined) return null;
  const span = wall.spans[0];
  const mid = pointOnFace(face, (span.fromMm + span.toMm) / 2);
  return (
    <>
      <StretchLine face={face} span={span} />
      <circle className={styles.badge} cx={mid.x} cy={mid.y} r={7 / scale} />
      <text className={styles.badgeText} x={mid.x} y={mid.y} fontSize={10 / scale}>
        !
      </text>
    </>
  );
};
