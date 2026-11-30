import type { ComponentType } from "react";
import type { KeyEventLike } from "../keymap/registry.ts";
import type { Point } from "../view/matrix.ts";

/** A pointer event on the canvas, as a tool sees it. */
export interface ToolPointer {
  /** Where the pointer is, in plan mm (not snapped). */
  readonly point: Point;
  /** Pixels per millimetre, to turn pixel tolerances into plan mm. */
  readonly scale: number;
  /** Alt is held: snapping is off. */
  readonly alt: boolean;
  /** Shift is held (Shift-click adds to the selection; the attic area tools free the angle). */
  readonly shift?: boolean;
}

/**
 * A tool that works on the canvas. The canvas hands it pointer events (unless it is panning),
 * the global key handler offers it every key first, and its Overlay is drawn over the plan.
 * Tools read and change the session through `sessionStore` and make plan changes through
 * `tools/gesture.ts` (a drawn shape) or `session.applyEdit` (a single click).
 *
 * To add one: write it (see `wallFace/wallFaceTool.ts`) and add it to CANVAS_TOOLS.
 */
export interface CanvasTool {
  pointerDown?(pointer: ToolPointer): void;
  pointerMove?(pointer: ToolPointer): void;
  /**
   * The primary button was released after a `pointerDown` (a drag ends). A tool that has this
   * keeps receiving the pointer while it is held, even outside the canvas.
   */
  pointerUp?(pointer: ToolPointer): void;
  /** A double click on the canvas (after its two pointer downs). */
  doubleClick?(pointer: ToolPointer): void;
  /** A key press while the tool is armed, before the keymap; true when the tool used it. */
  key?(event: KeyEventLike): boolean;
  /** Drop what is being drawn: the tool was switched, or the Level, mode or project changed. */
  reset?(): void;
  /** The pointer over the canvas while the tool is armed (a drawing tool: crosshair). */
  readonly cursor?: "crosshair";
  /** Drawn over the plan, in plan mm. */
  readonly Overlay?: ComponentType<{ scale: number }>;
  /** The tool's options, in the bar at the top centre of the canvas while it is armed. */
  readonly Options?: ComponentType;
}
