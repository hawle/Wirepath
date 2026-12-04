import { cn } from "@/lib/utils";
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { PlanCanvas } from "../canvas/PlanCanvas.tsx";
import { t } from "../messages/t.ts";
import { sessionStore } from "../session/store.ts";
import { isDrawingTool } from "../tools/registry.ts";
import { Panel3D } from "../view3d/Panel3D.tsx";
import { useWidenOnSelect } from "../view3d/reveal.ts";
import { SPLIT_MAX, SPLIT_MIN, useView3d, view3dStore } from "../view3d/view3dStore.ts";
import { Notice } from "./Notice.tsx";

/** Arrow keys on the divider move it by this share of the stage. */
const KEY_STEP = 0.05;

/** Arming a 2D tool (by key, from the rail or a Warning row) while only 3D shows brings the plan back (Both). */
function useToolShows2d() {
  useEffect(
    () =>
      sessionStore.subscribe((s, prev) => {
        if (s.tool === prev.tool || !isDrawingTool(s.tool)) return;
        if (!view3dStore.getState().show2d) view3dStore.getState().show("2d");
      }),
    [],
  );
}

/** The stage: the 2D plan, the 3D view, or both side by side (2D on the left) with a divider: Plan | Both | 3D. */
export function Stage() {
  const show2d = useView3d((s) => s.show2d);
  const show3d = useView3d((s) => s.show3d);
  const split = useView3d((s) => s.split);
  const stage = useRef<HTMLElement>(null);
  useToolShows2d();
  useWidenOnSelect();
  const both = show2d && show3d;

  const drag = (e: PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    const move = (ev: globalThis.PointerEvent) =>
      view3dStore.getState().setSplit((ev.clientX - box.left) / box.width);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };
  const nudge = (e: KeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? -KEY_STEP : e.key === "ArrowRight" ? KEY_STEP : 0;
    if (step === 0) return;
    e.preventDefault();
    view3dStore.getState().setSplit(split + step);
  };

  return (
    <main
      ref={stage}
      className="relative grid min-h-0 min-w-0 [grid-area:stage]"
      style={{
        gridTemplateColumns: both ? `minmax(0, ${split}fr) 6px minmax(0, ${1 - split}fr)` : "minmax(0, 1fr)",
      }}
    >
      {show2d && (
        <div className="relative grid min-h-0 min-w-0 *:[grid-area:1/1]" data-testid="panel-2d">
          <PlanCanvas />
          <Notice />
        </div>
      )}
      {both && (
        <div
          className={cn(
            "cursor-col-resize touch-none bg-border outline-none",
            "hover:bg-ring focus-visible:bg-ring",
          )}
          role="separator"
          aria-orientation="vertical"
          aria-label={t("panels.divider")}
          aria-valuemin={SPLIT_MIN * 100}
          aria-valuemax={SPLIT_MAX * 100}
          aria-valuenow={Math.round(split * 100)}
          tabIndex={0}
          onPointerDown={drag}
          onKeyDown={nudge}
        />
      )}
      {show3d && <Panel3D />}
    </main>
  );
}
