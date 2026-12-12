import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { useStore } from "zustand";
import { useAtticView } from "../attic/atticStore.ts";
import { useView3d } from "../view3d/view3dStore.ts";
import { AtticAreaLayer } from "../attic/AtticAreaLayer.tsx";
import { HeadroomLayer } from "../attic/HeadroomLayer.tsx";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { CalibrateCard } from "../underlay/CalibrateCard.tsx";
import { CalibrateLayer } from "../underlay/CalibrateLayer.tsx";
import { AlignmentLayer } from "../underlay/AlignmentLayer.tsx";
import { UnderlayLayer } from "../underlay/UnderlayLayer.tsx";
import { WarningMarkers } from "../warnings/WarningMarkers.tsx";
import { committedPlan, useWarningEntries } from "../warnings/useWarnings.ts";
import { ModeToggle } from "./ModeToggle.tsx";
import styles from "./PlanCanvas.module.css";
import { PlanDrawing } from "./PlanDrawing.tsx";
import { ZoomControl } from "./ZoomControl.tsx";
import { deviceDraft } from "../tools/device/state.ts";
import { CANVAS_TOOLS, resetToolsOnChange } from "../tools/registry.ts";
import { ToolOptions } from "../tools/ToolOptions.tsx";
import { ToolOverlay } from "../tools/ToolOverlay.tsx";
import type { ToolPointer } from "../tools/types.ts";
import { screenToPlan } from "../view/matrix.ts";
import { DevicesLayer } from "../devices/DevicesLayer.tsx";
import { useLinkPick } from "../devices/linkPick.ts";
import { OpeningsLayer } from "./OpeningsLayer.tsx";
import { SelectionLayer } from "./SelectionLayer.tsx";
import { IsolateVeil, SupplyPathVeil } from "./IsolateVeil.tsx";
import { PlanCircuitLines } from "../circuits/PlanCircuitLines.tsx";
import { RoutesLayer } from "../routing/RoutesLayer.tsx";
import { PinLayer } from "../routing/PinLayer.tsx";
import { useSameForRoutes, useSameUnlessRoutes } from "../routing/sameUnlessRoutes.ts";

// The layers that do not draw Routes skip a render when only the Routes changed (`useSameUnlessRoutes`).
const MemoUnderlayLayer = memo(UnderlayLayer);
const MemoHeadroomLayer = memo(HeadroomLayer);
const MemoPlanDrawing = memo(PlanDrawing);
const MemoOpeningsLayer = memo(OpeningsLayer);
const MemoAtticAreaLayer = memo(AtticAreaLayer);
const MemoDevicesLayer = memo(DevicesLayer);
const MemoIsolateVeil = memo(IsolateVeil);
const MemoAlignmentLayer = memo(AlignmentLayer);
const MemoRoutesLayer = memo(RoutesLayer);
// The tool overlays read the stores they need: a routing result does not re-render them.
const MemoToolOverlay = memo(ToolOverlay);

/** How much one wheel notch zooms: a pixel of wheel travel is this many e-folds. */
const WHEEL_ZOOM_SPEED = 0.002;
const LINE_HEIGHT_PX = 16;

/**
 * The canvas: the active Level drawn read-only in SVG under the view matrix, with the Floor /
 * Attic toggle and the zoom control. Pans while the Pan tool is armed or Space is held; the wheel zooms.
 */
export function PlanCanvas() {
  const plan = useSession((s) => s.plan);
  const levelId = useSession((s) => s.activeLevelId);
  const mode = useSession((s) => s.mode);
  const atticAreasOn = useView3d((s) => s.atticAreas);
  const calibrating = useSession((s) => s.tool === "calibrate" && s.mode === "floor");
  const view = useSession((s) => s.view);
  const panning = useSession((s) => s.tool === "pan" || s.spaceHeld);
  const tool = useSession((s) => s.tool);
  // Pick on plan (Switch links): a click picks a light.
  const linkPicking = useLinkPick((s) => s.picking !== null);
  const headroomShown = useAtticView((s) => s.headroomShown);
  const setViewport = useSession((s) => s.setViewport);
  const panBy = useSession((s) => s.panBy);
  const zoomAt = useSession((s) => s.zoomAt);
  // Markers belong to the committed Plan: they wait for a gesture to end.
  const warningPlan = useSession(committedPlan);
  const warnings = useWarningEntries();
  // The Plan for the layers that never draw Routes: kept while only the Routes change.
  const drawn = useSameUnlessRoutes(plan);
  const forRoutes = useSameForRoutes(plan);
  // The devices the Device tool's ghost draws as the group it would join: the plan leaves them out.
  const joiningKey = useStore(deviceDraft, (s) => s.ghost?.group?.deviceIds.join(" ") ?? "");
  const joining = useMemo(() => (joiningKey === "" ? [] : joiningKey.split(" ")), [joiningKey]);

  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // The canvas size drives the fit.
  useEffect(() => {
    const element = stage.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box !== undefined && box.width > 0 && box.height > 0) {
        setViewport({ width: box.width, height: box.height });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [setViewport]);

  // A tool drops what it was drawing when the tool, Level, mode or project changes.
  useEffect(() => resetToolsOnChange(), []);

  // React registers wheel listeners as passive, which cannot stop the page from scrolling.
  useEffect(() => {
    const element = svg.current;
    if (element === null) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = element.getBoundingClientRect();
      const pixels = e.deltaMode === 1 ? e.deltaY * LINE_HEIGHT_PX : e.deltaY;
      zoomAt({ x: e.clientX - rect.left, y: e.clientY - rect.top }, Math.exp(-pixels * WHEEL_ZOOM_SPEED));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const level = plan?.levels.find((l) => l.id === levelId);
  if (plan === null || drawn === null || levelId === null || level === undefined) return null;

  /** The pointer as the armed tool sees it, in plan mm. */
  const toolPointer = (e: MouseEvent<SVGSVGElement>): ToolPointer => {
    const rect = e.currentTarget.getBoundingClientRect();
    const point = screenToPlan(view, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    return { point, scale: view.scale, alt: e.altKey, shift: e.shiftKey };
  };
  const canvasTool = panning ? undefined : CANVAS_TOOLS[tool];

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (!panning && e.button === 0) {
      canvasTool?.pointerDown?.(toolPointer(e));
      // A tool that finishes on release keeps the pointer even when it leaves the canvas.
      if (canvasTool?.pointerUp !== undefined) e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }
    drag.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (d === null || d.pointerId !== e.pointerId) {
      canvasTool?.pointerMove?.(toolPointer(e));
      return;
    }
    panBy(e.clientX - d.x, e.clientY - d.y);
    drag.current = { ...d, x: e.clientX, y: e.clientY };
  };
  const endDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (drag.current?.pointerId !== e.pointerId) {
      if (e.type === "pointerup") canvasTool?.pointerUp?.(toolPointer(e));
      return;
    }
    drag.current = null;
    setDragging(false);
  };

  return (
    <div ref={stage} className={styles.stage}>
      <svg
        ref={svg}
        className={[styles.plan, panning ? styles.panning : "", dragging ? styles.dragging : ""].join(" ")}
        style={
          linkPicking
            ? { cursor: "crosshair" }
            : canvasTool?.cursor === undefined
              ? undefined
              : { cursor: canvasTool.cursor }
        }
        role="img"
        aria-label={t("canvas.label", { level: level.name })}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={(e) => {
          if (!panning) canvasTool?.doubleClick?.(toolPointer(e));
        }}
      >
        <g transform={`matrix(${view.scale} 0 0 ${view.scale} ${view.x} ${view.y})`}>
          {mode === "floor" && <MemoUnderlayLayer plan={drawn} levelId={levelId} />}
          {mode === "attic" && headroomShown && <MemoHeadroomLayer plan={drawn} levelId={levelId} />}
          <MemoPlanDrawing plan={drawn} levelId={levelId} mode={mode} scale={view.scale} />
          {mode === "floor" && <MemoOpeningsLayer plan={drawn} levelId={levelId} scale={view.scale} />}
          {mode === "attic" && atticAreasOn && (
            <MemoAtticAreaLayer plan={drawn} levelId={levelId} scale={view.scale} />
          )}
          <SupplyPathVeil />
          <MemoRoutesLayer plan={forRoutes!} levelId={levelId} mode={mode} scale={view.scale} />
          {mode === "floor" && <PlanCircuitLines plan={plan} levelId={levelId} scale={view.scale} />}
          {mode === "floor" && (
            <MemoDevicesLayer plan={drawn} levelId={levelId} scale={view.scale} hiddenIds={joining} />
          )}
          {warningPlan !== null && (
            <WarningMarkers
              plan={warningPlan}
              entries={warnings}
              levelId={levelId}
              mode={mode}
              scale={view.scale}
            />
          )}
          <PinLayer plan={plan!} levelId={levelId} scale={view.scale} />
          <MemoIsolateVeil plan={drawn} levelId={levelId} />
          {calibrating && <CalibrateLayer plan={plan} levelId={levelId} />}
          {mode === "floor" && !calibrating && <MemoAlignmentLayer plan={drawn} levelId={levelId} />}
          <SelectionLayer levelId={levelId} />
          <MemoToolOverlay scale={view.scale} />
        </g>
      </svg>
      <ModeToggle />
      <ToolOptions />
      <ZoomControl />
      {calibrating && <CalibrateCard />}
    </div>
  );
}
