import { createStore, useStore } from "zustand";
import type { SnapResult } from "../../canvas/snapping.ts";
import type { Point } from "../../view/matrix.ts";

/** The Rectangle room tool's drag while it is going on. */
export interface RectangleDraft {
  /** The corner the drag started at; null when no drag. */
  readonly start: Point | null;
  /** The raw cursor. */
  readonly cursor: Point | null;
  /** Where the opposite corner snapped (or where the first corner would, with no drag). */
  readonly snap: SnapResult | null;
  /** Typed width and height, as typed; "" when not typed. */
  readonly width: string;
  readonly height: string;
  /** Which of the two the typed keys go to. */
  readonly field: "width" | "height";
}

export const EMPTY_RECTANGLE: RectangleDraft = {
  start: null,
  cursor: null,
  snap: null,
  width: "",
  height: "",
  field: "width",
};

export const rectangleDraft = createStore<RectangleDraft>()(() => EMPTY_RECTANGLE);

export const useRectangleDraft = <T>(selector: (s: RectangleDraft) => T): T =>
  useStore(rectangleDraft, selector);
