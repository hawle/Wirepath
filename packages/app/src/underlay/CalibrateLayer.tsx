import type { Plan } from "@wirepath/engine";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { sessionStore, useSession } from "../session/store.ts";
import { formatLength } from "../units/length.ts";
import { screenToPlan, type Point } from "../view/matrix.ts";
import {
  endpointAt,
  imageToPlan,
  pixelDistance,
  placementOf,
  planToImage,
  provisionalPlacement,
  wholePixel,
} from "./geometry.ts";
import { useProjectImage } from "./useProjectImage.ts";
import { underlayStore, useUnderlay, type CalibrateTarget, type Edge } from "./underlayStore.ts";
import styles from "./underlay.module.css";

interface Props {
  plan: Plan;
  levelId: string;
}

/** A handle is grabbed within this many screen pixels. */
const GRAB_PX = 12;
const LOUPE_RADIUS = 64;
const LOUPE_ZOOM = 4;
/** Where the loupe sits relative to the pointer, in screen pixels. */
const LOUPE_OFFSET = 96;

/**
 * The Calibrate tool on the canvas, in plan mm: drag two points onto a known edge (a loupe shows
 * the pixels under the pointer), or drag a point already there to move it. The edge being drawn
 * is the Calibration's or the check measurement's (`target`); the card applies it. A catch-all
 * rect takes the pointer while the tool is armed; Space and the Pan tool still pan.
 */
export function CalibrateLayer({ plan, levelId }: Props) {
  const project = useSession((s) => s.project);
  const view = useSession((s) => s.view);
  const viewport = useSession((s) => s.viewport);
  const unit = plan.preferences.lengthUnit;
  const pending = useUnderlay((s) => (s.pending?.levelId === levelId ? s.pending : null));
  const target = useUnderlay((s) => s.target);
  const draft = useUnderlay((s) => s.draft);
  const underlay = plan.underlays.find((u) => u.levelId === levelId);
  const stored = useProjectImage(project, underlay?.file);
  const info = underlay === undefined ? (pending?.info ?? null) : stored;

  const dragging = useRef<{ pointerId: number; fixed: Point; moves: "a" | "b" } | null>(null);
  const [cursor, setCursor] = useState<{ screen: Point; px: Point } | null>(null);
  const clip = useId().replace(/:/g, "");

  // Edges are drawn only while the tool is armed; leaving it drops what was not applied.
  useEffect(() => () => underlayStore.getState().clearDrafts(), []);

  if (info === null) return null;
  const placement = underlay === undefined ? provisionalPlacement(info.width) : placementOf(underlay);
  const toPlan = (px: Point) => imageToPlan(placement, px);
  /** Screen pixels per image pixel. */
  const pxScale = view.scale * placement.mmPerPx;

  const storedEdge = (which: CalibrateTarget): Edge | null => {
    const m = which === "calibration" ? underlay?.calibration : underlay?.checkMeasurement;
    return m === undefined ? null : { a: m.pointA, b: m.pointB };
  };
  const edgeOf = (which: CalibrateTarget): Edge | null => draft[which] ?? storedEdge(which);

  const pointerAt = (e: PointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    const box = svg?.getBoundingClientRect();
    const screen = { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) };
    return { screen, px: planToImage(placement, screenToPlan(view, screen)) };
  };

  const onPointerDown = (e: PointerEvent<SVGRectElement>) => {
    if (e.button !== 0 || sessionStore.getState().spaceHeld) return;
    const { screen, px } = pointerAt(e);
    const current = edgeOf(target);
    const end = current === null ? null : endpointAt(current, px, GRAB_PX / pxScale);
    const store = underlayStore.getState();
    if (current !== null && end !== null) {
      const other = end === "a" ? current.b : current.a;
      dragging.current = { pointerId: e.pointerId, fixed: other, moves: end };
      store.setDraft(target, end === "a" ? { a: wholePixel(px), b: other } : { a: other, b: wholePixel(px) });
    } else {
      const start = wholePixel(px);
      dragging.current = { pointerId: e.pointerId, fixed: start, moves: "b" };
      store.setDraft(target, { a: start, b: start });
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setCursor({ screen, px });
  };
  const onPointerMove = (e: PointerEvent<SVGRectElement>) => {
    const drag = dragging.current;
    if (drag === null || drag.pointerId !== e.pointerId) return;
    const { screen, px } = pointerAt(e);
    const moved = wholePixel(px);
    underlayStore
      .getState()
      .setDraft(target, drag.moves === "b" ? { a: drag.fixed, b: moved } : { a: moved, b: drag.fixed });
    setCursor({ screen, px });
  };
  const onPointerEnd = (e: PointerEvent<SVGRectElement>) => {
    if (dragging.current?.pointerId !== e.pointerId) return;
    dragging.current = null;
    setCursor(null);
    const edge = underlayStore.getState().draft[target];
    // A click without a drag is not an edge.
    if (edge !== null && pixelDistance(edge.a, edge.b) < 1) underlayStore.getState().setDraft(target, null);
  };

  const r = 6 / view.scale;
  const font = 12 / view.scale;
  const drawEdge = (which: CalibrateTarget) => {
    const edge = edgeOf(which);
    if (edge === null) return null;
    const a = toPlan(edge.a);
    const b = toPlan(edge.b);
    const applied = draft[which] === null;
    const length = pixelDistance(edge.a, edge.b) * placement.mmPerPx;
    const real =
      which === "calibration" ? underlay?.calibration.realLengthMm : underlay?.checkMeasurement?.realLengthMm;
    // An applied edge is labelled with its real length; one still being drawn with how long the image reads it.
    const label = applied && underlay !== undefined ? formatLength(real ?? length, unit) : null;
    return (
      <g
        key={which}
        data-edge={which}
        data-applied={applied ? "true" : undefined}
        className={[
          styles.edge,
          which === target ? styles.activeEdge : "",
          applied ? styles.appliedEdge : "",
        ].join(" ")}
      >
        <line className={styles.guide} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        <circle className={styles.point} cx={a.x} cy={a.y} r={r} />
        <circle className={styles.point} cx={b.x} cy={b.y} r={r} />
        <text className={styles.tag} x={a.x + 9 / view.scale} y={a.y - 9 / view.scale} fontSize={font}>
          {which === "calibration" ? "A" : "a"}
        </text>
        <text className={styles.tag} x={b.x + 9 / view.scale} y={b.y - 9 / view.scale} fontSize={font}>
          {which === "calibration" ? "B" : "b"}
        </text>
        {label !== null && (
          <text
            className={styles.tag}
            x={(a.x + b.x) / 2}
            y={(a.y + b.y) / 2 - 10 / view.scale}
            fontSize={font}
            textAnchor="middle"
          >
            {label}
          </text>
        )}
      </g>
    );
  };

  const loupe = cursor === null ? null : loupeAt(cursor, viewport);
  const at = cursor === null ? null : toPlan(cursor.px);

  return (
    <g data-calibrate="">
      <rect
        className={styles.catcher}
        x={-1e7}
        y={-1e7}
        width={2e7}
        height={2e7}
        data-calibrate-surface=""
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      />
      {drawEdge("calibration")}
      {drawEdge("check")}
      {cursor !== null && at !== null && loupe !== null && (
        <g
          className={styles.loupe}
          data-loupe=""
          transform={`translate(${at.x} ${at.y}) scale(${1 / view.scale})`}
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
      )}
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
