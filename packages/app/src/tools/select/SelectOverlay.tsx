import { useMemo } from "react";
import { SnapGuides } from "../../canvas/SnapGuides.tsx";
import { useSession } from "../../session/store.ts";
import { usePlanApartFromRoutes } from "../../routing/sameUnlessRoutes.ts";
import { DragSnapOverlay } from "../opening/DragSnapOverlay.tsx";
import { useCornerDrag } from "./cornerDrag.ts";
import { FaceHandle } from "./FaceHandle.tsx";
import styles from "./SelectOverlay.module.css";

/** Size of a corner square, in pixels. */
const CORNER_PX = 6;
/** How far, in pixels, the stuck line reaches past the corner's old and new places. */
const LINE_REACH_PX = 60;

/**
 * Select's overlay in Floor mode: a small square on every corner (face end, Room divider corner)
 * of the Level, which a drag moves; while a corner is dragged, the face line it is stuck to and
 * its snap guides; the selected face's midpoint handle (FaceHandle); and the jamb snap of an
 * Opening being dragged (DragSnapOverlay).
 */
export function SelectOverlay({ scale }: { scale: number }) {
  const plan = usePlanApartFromRoutes();
  const levelId = useSession((s) => s.activeLevelId);
  const floor = useSession((s) => s.mode === "floor");
  const drag = useCornerDrag();

  const corners = useMemo(() => {
    const seen = new Map<string, { x: number; y: number }>();
    for (const f of plan?.wallFaces ?? []) {
      if (f.levelId !== levelId) continue;
      for (const p of [f.a, f.b]) seen.set(`${p.x},${p.y}`, p);
    }
    for (const d of plan?.roomDividers ?? []) {
      if (d.levelId === levelId) for (const p of d.polyline) seen.set(`${p.x},${p.y}`, p);
    }
    return [...seen.entries()];
  }, [plan, levelId]);

  if (!floor) return <DragSnapOverlay scale={scale} />;
  const size = CORNER_PX / scale;
  const line = drag?.at?.line ?? null;
  const reach = LINE_REACH_PX / scale;
  const point = drag?.at?.snap.point;
  return (
    <g>
      {corners.map(([key, p]) => (
        <rect
          key={key}
          className={styles.corner}
          data-corner={key}
          x={p.x - size / 2}
          y={p.y - size / 2}
          width={size}
          height={size}
        />
      ))}
      {line !== null && point !== undefined && (
        <line
          className={styles.line}
          data-corner-line={line.id}
          x1={line.origin.x - line.dir.x * reach}
          y1={line.origin.y - line.dir.y * reach}
          x2={point.x + line.dir.x * reach}
          y2={point.y + line.dir.y * reach}
        />
      )}
      {drag?.at != null && <SnapGuides snap={drag.at.snap} scale={scale} />}
      <FaceHandle scale={scale} />
      <DragSnapOverlay scale={scale} />
    </g>
  );
}
