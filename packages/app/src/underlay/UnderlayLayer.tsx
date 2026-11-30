import { applyEdit as engineApplyEdit, EditError, type Plan } from "@wirepath/engine";
import { useRef, type PointerEvent } from "react";
import { useSession, sessionStore } from "../session/store.ts";
import { placementOf, provisionalPlacement, type Placement } from "./geometry.ts";
import { useProjectImage } from "./useProjectImage.ts";
import { useUnderlay } from "./underlayStore.ts";
import styles from "./underlay.module.css";

interface Props {
  plan: Plan;
  levelId: string;
}

/**
 * The Level's image, drawn beneath the plan in plan mm. Locked (no pointer events) so tracing
 * never nudges it; with Move image on it drags like any plan object, one undo step per drag.
 * An image that has no Calibration yet is drawn at a provisional size.
 */
export function UnderlayLayer({ plan, levelId }: Props) {
  const project = useSession((s) => s.project);
  const scale = useSession((s) => s.view.scale);
  const pending = useUnderlay((s) => (s.pending?.levelId === levelId ? s.pending : null));
  const moveImage = useUnderlay((s) => s.moveImage);
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  const stored = useProjectImage(project, underlay?.file);
  const drag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    base: Plan;
    offset: Plan["underlays"][number]["offset"];
  } | null>(null);

  const info = underlay === undefined ? (pending?.info ?? null) : stored;
  if (info === null) return null;
  const placement: Placement =
    underlay === undefined ? provisionalPlacement(info.width) : placementOf(underlay);
  const movable = moveImage && underlay !== undefined;

  const onPointerDown = (e: PointerEvent<SVGImageElement>) => {
    const session = sessionStore.getState();
    if (!movable || e.button !== 0 || session.spaceHeld || underlay === undefined) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      base: plan,
      offset: underlay.offset,
    };
    session.beginGesture();
  };
  const onPointerMove = (e: PointerEvent<SVGImageElement>) => {
    const d = drag.current;
    if (d === null || d.pointerId !== e.pointerId) return;
    const offset = {
      x: Math.round(d.offset.x + (e.clientX - d.x) / scale),
      y: Math.round(d.offset.y + (e.clientY - d.y) / scale),
    };
    try {
      sessionStore
        .getState()
        .previewPlan(engineApplyEdit(d.base, { type: "updateUnderlay", levelId, changes: { offset } }));
    } catch (error) {
      if (!(error instanceof EditError)) throw error;
    }
  };
  const onPointerEnd = (e: PointerEvent<SVGImageElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current = null;
    sessionStore.getState().endGesture();
  };

  return (
    <image
      data-underlay={levelId}
      className={movable ? styles.movable : styles.locked}
      href={info.url}
      width={info.width}
      height={info.height}
      opacity={underlay?.opacity ?? 0.85}
      transform={`translate(${placement.offset.x} ${placement.offset.y}) scale(${placement.mmPerPx})`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    />
  );
}
