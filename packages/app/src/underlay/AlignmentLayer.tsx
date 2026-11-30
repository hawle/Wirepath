import type { Plan } from "@wirepath/engine";
import { useEffect, useState, type PointerEvent } from "react";
import { sessionStore, useSession } from "../session/store.ts";
import { screenToPlan, type Point } from "../view/matrix.ts";
import { setAlignmentPoint } from "./actions.ts";
import { imageToPlan, placementOf, planToImage, wholePixel } from "./geometry.ts";
import { Loupe } from "./Loupe.tsx";
import { underlayStore, useUnderlay } from "./underlayStore.ts";
import { useProjectImage } from "./useProjectImage.ts";
import styles from "./underlay.module.css";

interface Props {
  plan: Plan;
  levelId: string;
}

/**
 * The Level's Alignment point as a small marker on the image, and, while the pick is armed, a
 * catch-all rect that takes one click (with the Calibrate loupe under the pointer) to set it.
 * Esc cancels the pick. The marker is drawn only for a Level that has an Underlay and a point.
 */
export function AlignmentLayer({ plan, levelId }: Props) {
  const project = useSession((s) => s.project);
  const view = useSession((s) => s.view);
  const viewport = useSession((s) => s.viewport);
  const aligning = useUnderlay((s) => s.aligning);
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  const info = useProjectImage(project, underlay?.file);
  const [cursor, setCursor] = useState<{ screen: Point; px: Point } | null>(null);

  useEffect(() => {
    if (!aligning) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      underlayStore.getState().setAligning(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      setCursor(null);
    };
  }, [aligning]);

  if (underlay === undefined) return null;
  const placement = placementOf(underlay);
  const pxScale = view.scale * placement.mmPerPx;

  const pointerAt = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
    const screen = { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) };
    return { screen, px: planToImage(placement, screenToPlan(view, screen)) };
  };
  const onPointerDown = (e: PointerEvent<SVGRectElement>) => {
    if (e.button !== 0 || sessionStore.getState().spaceHeld) return;
    e.stopPropagation();
    setAlignmentPoint(wholePixel(pointerAt(e).px));
  };

  const marker =
    underlay.alignmentPoint === undefined ? null : imageToPlan(placement, underlay.alignmentPoint);
  const r = 7 / view.scale;
  const at = cursor === null ? null : imageToPlan(placement, cursor.px);

  return (
    <g data-alignment="">
      {aligning && (
        <rect
          className={styles.catcher}
          x={-1e7}
          y={-1e7}
          width={2e7}
          height={2e7}
          data-alignment-surface=""
          onPointerDown={onPointerDown}
          onPointerMove={(e) => setCursor(pointerAt(e))}
          onPointerLeave={() => setCursor(null)}
        />
      )}
      {marker !== null && (
        <g data-alignment-marker="" className={styles.edge}>
          <circle className={styles.point} cx={marker.x} cy={marker.y} r={r} />
          <line
            className={styles.point}
            x1={marker.x - 1.6 * r}
            y1={marker.y}
            x2={marker.x + 1.6 * r}
            y2={marker.y}
          />
          <line
            className={styles.point}
            x1={marker.x}
            y1={marker.y - 1.6 * r}
            x2={marker.x}
            y2={marker.y + 1.6 * r}
          />
        </g>
      )}
      {aligning && cursor !== null && at !== null && info !== null && (
        <Loupe
          cursor={cursor}
          at={at}
          info={info}
          pxScale={pxScale}
          viewScale={view.scale}
          viewport={viewport}
        />
      )}
    </g>
  );
}
