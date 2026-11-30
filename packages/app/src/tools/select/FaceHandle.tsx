import { midpointOf, normalOf } from "../../canvas/faceMove.ts";
import { Label } from "../../canvas/marks.tsx";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { useSession } from "../../session/store.ts";
import { formatLength } from "../../units/length.ts";
import { handleFace, useFaceDrag } from "./faceDrag.ts";
import styles from "./SelectOverlay.module.css";

/** Half the diamond's diagonal, in pixels. */
const HANDLE_PX = 5;
/** How far beside the midpoint the distance label sits, in pixels. */
const LABEL_PX = 18;

/**
 * The selected Wall face's midpoint handle (a small diamond), which drags the face straight
 * across; while it is dragged, the signed distance moved beside it and the snap guides.
 */
export function FaceHandle({ scale }: { scale: number }) {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const selection = useSession((s) => s.selection);
  const drag = useFaceDrag();
  if (plan === null || levelId === null) return null;
  const face = handleFace(plan, levelId, selection);
  if (face === null) return null;
  const m = midpointOf(face);
  const r = HANDLE_PX / scale;
  const distance = drag?.moved === true ? (drag.at?.distanceMm ?? 0) : null;
  const n = normalOf(face);
  return (
    <g>
      <path
        className={styles.handle}
        data-face-handle={face.id}
        d={`M${m.x},${m.y - r}L${m.x + r},${m.y}L${m.x},${m.y + r}L${m.x - r},${m.y}Z`}
      />
      {distance !== null && (
        <Label
          at={{ x: m.x + (n.x * LABEL_PX) / scale, y: m.y + (n.y * LABEL_PX) / scale }}
          text={`${distance > 0 ? "+" : ""}${formatLength(distance, plan.preferences.lengthUnit)}`}
          scale={scale}
          tone="draft"
        />
      )}
      {drag?.at != null && drag.at.snap.kind !== null && <SnapGuides snap={drag.at.snap} scale={scale} />}
    </g>
  );
}
